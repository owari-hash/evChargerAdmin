'use client';

import * as React from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import {
  BarChart3,
  Coins,
  User,
  ShieldCheck,
  Zap,
  CreditCard,
  Download,
  FileSpreadsheet,
  Search,
  Calendar,
  ChevronDown,
  ChevronRight,
  Plug,
  TrendingUp,
  Wallet,
  X,
  Plus,
  Trash2,
  Pencil,
} from 'lucide-react';
import { api, apiUrl, fetcher } from '@/lib/client';
import {
  connectorLetter,
  formatAmount,
  formatDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatPercent,
  formatWh,
} from '@/lib/format';
import type {
  ChargePoint,
  Client,
  Paginated,
  ReportSummary,
  SessionDriverFields,
  SessionPaymentFields,
  SessionPaymentMethod,
  SessionUser,
} from '@/lib/types';
import { Badge, Button, Card, Field, Input, Select, type Tone } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/modal';
import { DateRangePicker, toIsoDate, type DateRange } from '@/components/ui/date-picker';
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
import * as XLSX from 'xlsx';
import { toast } from 'sonner';
import { PageToolbar } from '@/components/ui/page-toolbar';
import { StatCard, StatGrid } from '@/components/stat-card';
import { cn } from '@/lib/cn';
import {
  buildStationRevenueWorkbook,
  downloadWorkbook,
  revenueReportFileName,
  type RevenueReportMeter,
  type RevenueReportParams,
  type RevenueReportRecipient,
} from '@/lib/revenue-report-excel';
import {
  ProfitAllocationTab,
  computeStationProfit,
  loadProfitConfigs,
  type StationProfitConfig,
} from './profit-allocation-tab';

function localDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

function rangeStart(iso: string): string | undefined {
  return localDate(iso)?.toISOString();
}

function rangeEnd(iso: string): string | undefined {
  const d = localDate(iso);
  if (!d) return undefined;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).toISOString();
}

function currentMonthRange(): DateRange {
  const today = new Date();
  return {
    from: toIsoDate(new Date(today.getFullYear(), today.getMonth(), 1)),
    to: toIsoDate(today),
  };
}

function todayRange(): DateRange {
  const today = new Date();
  return {
    from: toIsoDate(today),
    to: toIsoDate(today),
  };
}

function last7DaysRange(): DateRange {
  const today = new Date();
  const prior = new Date();
  prior.setDate(today.getDate() - 6);
  return {
    from: toIsoDate(prior),
    to: toIsoDate(today),
  };
}

function lastMonthRange(): DateRange {
  const today = new Date();
  const firstOfLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const lastOfLastMonth = new Date(today.getFullYear(), today.getMonth(), 0);
  return {
    from: toIsoDate(firstOfLastMonth),
    to: toIsoDate(lastOfLastMonth),
  };
}

type TabKey = 'profit' | 'stations' | 'daily' | 'connectors' | 'sessions';

/** Төлбөрийн хэлбэр — labels for how a session was paid. */
const PAYMENT_METHOD_META: Record<SessionPaymentMethod, { label: string; tone: Tone }> = {
  WALLET: { label: 'Хэтэвч', tone: 'brand' },
  QPAY: { label: 'QPay', tone: 'info' },
  QPAY_QUICKQR: { label: 'QPay QR', tone: 'info' },
  GOLOMT: { label: 'Карт · Голомт', tone: 'info' },
  SOCIALPAY: { label: 'SocialPay', tone: 'info' },
  TOKI: { label: 'Toki Pay', tone: 'info' },
  INTERNAL: { label: 'Байгууллага', tone: 'idle' },
  FREE: { label: 'Төлбөргүй', tone: 'idle' },
  UNPAID: { label: 'Төлөгдөөгүй', tone: 'danger' },
};

const WALLET_OWNER_LABEL: Record<string, string> = {
  USER: 'апп',
  IDTAG: 'карт',
  CLIENT: 'байгууллага',
};

function paymentMethodLabel(p: SessionPaymentFields): string {
  if (!p.paymentMethod) return '—';
  const base = PAYMENT_METHOD_META[p.paymentMethod]?.label ?? p.paymentMethod;
  const owner = p.paymentMethod === 'WALLET' && p.walletOwnerType ? WALLET_OWNER_LABEL[p.walletOwnerType] : '';
  return owner ? `${base} (${owner})` : base;
}

function PaymentMethodBadge({ session }: { session: SessionPaymentFields }) {
  if (!session.paymentMethod) return <span className="text-[var(--color-fg-subtle)]">—</span>;
  const meta = PAYMENT_METHOD_META[session.paymentMethod];
  return (
    <Badge tone={meta?.tone ?? 'idle'} className="text-[10px] py-0 px-1.5 whitespace-nowrap">
      {paymentMethodLabel(session)}
    </Badge>
  );
}

/** Зарцуулсан хугацаа — charging duration, e.g. "1 ц 23 мин". */
function durationMinutes(start?: string | null, stop?: string | null): number | null {
  if (!start || !stop) return null;
  const ms = new Date(stop).getTime() - new Date(start).getTime();
  return Number.isFinite(ms) && ms >= 0 ? Math.round(ms / 60000) : null;
}

function durationText(start?: string | null, stop?: string | null): string {
  const min = durationMinutes(start, stop);
  if (min == null) return '—';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h} ц ${m} мин` : `${m} мин`;
}

/** Утас — the driver's phone number. */
function DriverCell({ session }: { session: SessionDriverFields }) {
  return session.driverPhone ? (
    <span className="font-mono text-[11px] text-[var(--color-fg)] whitespace-nowrap">{session.driverPhone}</span>
  ) : (
    <span className="text-[11px] text-[var(--color-fg-subtle)]">—</span>
  );
}

/** Wallet balance left after the session (үлдэгдэл); dash when no wallet was charged. */
function balanceText(p: SessionPaymentFields): string {
  return p.balanceAfter == null ? '—' : formatMoney(p.balanceAfter);
}

/** Response of GET /reports/sessions-export. */
interface StationSessionsExport {
  station: {
    id: string;
    cpId: string;
    name: string;
    address: string;
    vendor: string;
    model: string;
    serialNumber: string;
    tariffPerKwh: number | null;
    tariffZones: { name?: string; startMinute?: number; endMinute?: number; tariffPerKwh?: number }[];
  };
  client?: {
    id: string;
    name: string;
    businessRegister?: string;
    feePercent?: number | null;
  } | null;
  contactsMasked: boolean;
  totals: { sessionsCount: number; driversCount: number; energyKwh: number; gross: number; fee: number; net: number };
  sessions: ({
    id: number;
    connectorId: number;
    idTag: string;
    driverName: string;
    driverPhone: string;
    driverEmail: string;
    driverType: string;
    vehicle: string;
    vehicleVin: string;
    vehicleBatteryKwh: number | null;
    startTimestamp: string;
    stopTimestamp: string | null;
    durationMin: number | null;
    meterStartWh: number;
    meterStopWh: number | null;
    energyKwh: number;
    avgPowerKw: number | null;
    startSocPercent: number | null;
    endSocPercent: number | null;
    tariffPerKwh: number | null;
    energyCost: number;
    feePercent: number;
    feeAmount: number;
    cost: number;
    clientNet: number;
    stopReason: string;
    startedRemotely: boolean;
    paymentProvider: string;
    paymentStatus: string;
    paidAmount: number | null;
    ebarimtStatus: string;
    ebarimtReceiptId: string;
    refundAmount: number | null;
    stationError: string;
    stationErrorVendorCode?: string;
    stationErrorTitle?: string;
  } & SessionPaymentFields)[];
}

export function ReportsView({ user }: { user: SessionUser | null }) {
  const isClient = user?.role === 'CLIENT';
  const [range, setRange] = React.useState<DateRange>(currentMonthRange);
  const [selectedStation, setSelectedStation] = React.useState<string>('all');
  const [selectedClient, setSelectedClient] = React.useState<string>(user?.clientId ?? 'all');
  const [activeTab, setActiveTab] = React.useState<TabKey>('profit');
  const [searchQuery, setSearchQuery] = React.useState<string>('');
  const [profitConfigs, setProfitConfigs] = React.useState<Record<string, StationProfitConfig>>(() =>
    loadProfitConfigs(),
  );
  const saveProfitConfig = React.useCallback((stationId: string, cfg: StationProfitConfig) => {
    setProfitConfigs((prev) => {
      const next = { ...prev, [stationId]: cfg };
      try {
        window.localStorage.setItem('eplug.reports.profitConfig.v1', JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);
  const [expandedStationIds, setExpandedStationIds] = React.useState<Record<string, boolean>>({});

  // Toggle drilldown for a specific station
  function toggleStationExpand(stationId: string) {
    setExpandedStationIds((prev) => ({
      ...prev,
      [stationId]: !prev[stationId],
    }));
  }

  // Load clients if operator/admin for the client filter
  const { data: clientsData } = useSWR<Paginated<Client>>(
    !isClient ? apiUrl('clients', { limit: 200 }) : null,
    fetcher,
  );
  const clientOptions = clientsData?.data ?? [];

  // Load stations for dropdown
  const { data: stationsData } = useSWR<{ data: ChargePoint[] }>(
    apiUrl('charge-points', { limit: 200 }),
    fetcher,
  );
  const stationOptions = stationsData?.data ?? [];

  // Query reports summary
  const queryParams: Record<string, string | undefined> = {
    from: rangeStart(range.from),
    to: rangeEnd(range.to),
  };
  if (selectedStation !== 'all') {
    queryParams.chargePointId = selectedStation;
  }
  if (!isClient && selectedClient !== 'all') {
    queryParams.clientId = selectedClient;
  }

  const reportsUrl = apiUrl('reports/summary', queryParams);
  const { data, error, isLoading } = useSWR<ReportSummary>(reportsUrl, fetcher, {
    keepPreviousData: true,
  });

  const totals = data?.totals;
  const rawStations = data?.stations ?? [];
  const daily = data?.daily ?? [];
  const connectors = data?.connectors ?? [];
  const sessions = data?.recentSessions ?? [];
  const byPaymentMethod = data?.byPaymentMethod ?? [];
  const sessionsTruncated = !!data?.sessionsTruncated;

  // Filter stations based on search query (name, cpId, address)
  const stations = React.useMemo(() => {
    if (!searchQuery.trim()) return rawStations;
    const q = searchQuery.toLowerCase().trim();
    return rawStations.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.cpId.toLowerCase().includes(q) ||
        (s.address && s.address.toLowerCase().includes(q)),
    );
  }, [rawStations, searchQuery]);

  // Calculated average fee percent
  const avgFeePercent = React.useMemo(() => {
    if (totals?.gross && totals.gross > 0 && totals.fee != null) {
      return ((totals.fee / totals.gross) * 100).toFixed(1);
    }
    return '20.0';
  }, [totals?.gross, totals?.fee]);

  // Helper to auto-fit columns in Excel worksheet
  function autoFitColumns(rows: (string | number)[][]) {
    if (!rows.length) return [];
    return rows[0].map((_, colIdx) => {
      const maxLen = rows.reduce((max, row) => {
        const cellVal = row[colIdx] != null ? String(row[colIdx]) : '';
        return Math.max(max, cellVal.length);
      }, 10);
      return { wch: Math.min(Math.max(maxLen + 2, 10), 60) };
    });
  }

  type ExportCell = string | number | null | undefined;
  interface ExportData {
    headers: string[];
    rows: ExportCell[][];
    /** Footer (хөл дүн) row, appended after a blank line. */
    total: ExportCell[];
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const sumOf = <T,>(items: T[], f: (x: T) => number | null | undefined) =>
    round2(items.reduce((a, x) => a + (f(x) ?? 0), 0));

  /**
   * Builds a worksheet: auto-fit columns, numbers shown as 123,123.00 (cells stay numeric so
   * Excel can still sum them). ID-like columns (№, Цэнэглэлтийн дугаар) stay plain.
   */
  function buildSheet(rows: ExportCell[][]): XLSX.WorkSheet {
    const clean = rows.map((r) => r.map((v) => (v == null ? '' : v)));
    const ws = XLSX.utils.aoa_to_sheet(clean);
    const header = clean[0] ?? [];
    clean.forEach((row, r) =>
      row.forEach((v, c) => {
        if (typeof v !== 'number' || header[c] === '№' || header[c] === 'Цэнэглэлтийн дугаар') return;
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        if (cell) cell.z = '#,##0.00';
      }),
    );
    ws['!cols'] = autoFitColumns(clean);
    return ws;
  }

  function appendExportSheet(wb: XLSX.WorkBook, name: string, data: ExportData) {
    XLSX.utils.book_append_sheet(wb, buildSheet([data.headers, ...data.rows, [], data.total]), name);
  }

  // Get structured export data per tab
  function getStationsExportData(): ExportData {
    const headers = ['№', 'Станц ID', 'Станцын нэр', 'Хаяг', 'Цэнэглэлтийн тоо', 'Эрчим хүч (кВтц)', 'Үндсэн тариф (₮)', 'Дүн (₮)'];
    const rows = rawStations.map((s, idx) => [
      idx + 1,
      s.cpId,
      s.name,
      s.address ?? '',
      s.sessionsCount,
      s.energyKwh,
      s.tariffPerKwh ?? 0,
      s.gross,
    ]);
    const total = [
      'НИЙТ', `${rawStations.length} станц`, '', '',
      sumOf(rawStations, (s) => s.sessionsCount),
      sumOf(rawStations, (s) => s.energyKwh),
      '',
      sumOf(rawStations, (s) => s.gross),
    ];
    return { headers, rows, total };
  }

  function getDailyExportData(): ExportData {
    const headers = ['№', 'Огноо', 'Цэнэглэлтийн тоо', 'Эрчим хүч (кВтц)', 'Дүн (₮)'];
    const rows = daily.map((d, idx) => [idx + 1, formatDate(d.date), d.sessionsCount, d.energyKwh, d.gross]);
    const total = [
      'НИЙТ', `${daily.length} өдөр`,
      sumOf(daily, (d) => d.sessionsCount),
      sumOf(daily, (d) => d.energyKwh),
      sumOf(daily, (d) => d.gross),
    ];
    return { headers, rows, total };
  }

  function getConnectorsExportData(): ExportData {
    const headers = ['№', 'Станцын нэр', 'Станц ID', 'Холбогч', 'Цэнэглэлтийн тоо', 'Эрчим хүч (кВтц)', 'Дүн (₮)'];
    const rows = connectors.map((c, idx) => [
      idx + 1,
      c.stationName,
      c.cpId,
      `Буу ${connectorLetter(c.connectorId)}`,
      c.sessionsCount,
      c.energyKwh,
      c.gross,
    ]);
    const total = [
      'НИЙТ', '', '', `${connectors.length} буу`,
      sumOf(connectors, (c) => c.sessionsCount),
      sumOf(connectors, (c) => c.energyKwh),
      sumOf(connectors, (c) => c.gross),
    ];
    return { headers, rows, total };
  }

  function getSessionsExportData(): ExportData {
    const headers = [
      '№', 'Цэнэглэлтийн дугаар', 'Станцын нэр', 'Станц ID', 'Холбогч', 'Утас', 'Тээврийн хэрэгсэл',
      'Эхэлсэн хугацаа', 'Дууссан хугацаа', 'Зарцуулсан хугацаа (мин)', 'Хэрэглээ (кВтц)', 'Тариф (₮/кВтц)', 'Дүн (₮)',
      'Төлбөрийн хэлбэр', 'Хэтэвчээс (₮)', 'Шууд төлсөн (₮)', 'Үлдэгдэл (₮)',
    ];
    const rows = sessions.map((tx, idx) => [
      idx + 1,
      `#${tx.id}`,
      tx.stationName,
      tx.cpId,
      `Буу ${connectorLetter(tx.connectorId)}`,
      tx.driverPhone || '',
      tx.vehicleModel || '',
      formatDateTime(tx.startTimestamp),
      formatDateTime(tx.stopTimestamp),
      durationMinutes(tx.startTimestamp, tx.stopTimestamp) ?? '',
      tx.energyKwh,
      round2(tx.tariffPerKwh || 0),
      tx.cost,
      paymentMethodLabel(tx),
      tx.walletPaid ?? 0,
      tx.directPaid ?? 0,
      tx.balanceAfter ?? '',
    ]);
    const total = [
      'НИЙТ', `${sessions.length} цэнэглэлт`, '', '', '',
      `${new Set(sessions.map((tx) => tx.idTag)).size} хэрэглэгч`, '', '', '',
      sumOf(sessions, (tx) => durationMinutes(tx.startTimestamp, tx.stopTimestamp)),
      sumOf(sessions, (tx) => tx.energyKwh),
      '',
      sumOf(sessions, (tx) => tx.cost),
      '',
      sumOf(sessions, (tx) => tx.walletPaid),
      sumOf(sessions, (tx) => tx.directPaid),
      '',
    ];
    return { headers, rows, total };
  }

  function getProfitExportData() {
    const headers = [
      '№',
      'Станцын ID',
      'Нэр',
      'Цэнэглэлт',
      'Эрчим хүч (кВт·ц)',
      'Орлого (₮)',
      'Нийт зардал (₮)',
      'Ашиг (₮)',
      'Эзэмшигч (₮)',
      'Support (₮)',
      'SW (₮)',
      'Цэвэр ашиг (₮)',
      'Хөрөнгө оруулалт (₮)',
      'Үлдэгдэл (₮)',
    ];
    const computed = stations.map((st) => ({ st, ...computeStationProfit(st, profitConfigs[st.chargePointId]) }));
    const rows = computed.map((r, i) => [
      i + 1,
      r.st.cpId,
      r.st.name || r.st.cpId,
      r.st.sessionsCount,
      Number(r.st.energyKwh.toFixed(2)),
      r.revenue,
      r.totalCost,
      r.profit,
      r.owners,
      r.support,
      r.sw,
      r.pureProfit,
      r.investment,
      r.remainingInvestment,
    ]);
    const total = [
      'Нийт',
      `${computed.length} станц`,
      '',
      sumOf(computed, (r) => r.st.sessionsCount),
      Number(sumOf(computed, (r) => r.st.energyKwh).toFixed(2)),
      sumOf(computed, (r) => r.revenue),
      sumOf(computed, (r) => r.totalCost),
      sumOf(computed, (r) => r.profit),
      sumOf(computed, (r) => r.owners),
      sumOf(computed, (r) => r.support),
      sumOf(computed, (r) => r.sw),
      sumOf(computed, (r) => r.pureProfit),
      sumOf(computed, (r) => r.investment),
      sumOf(computed, (r) => r.remainingInvestment),
    ];
    return { headers, rows, total };
  }

  // Export current active tab as Excel (.xlsx)
  function exportActiveTabExcel() {
    let sheetName = 'Станцын тайлан';
    let data = getStationsExportData();
    let prefix = 'station-report';

    if (activeTab === 'profit') {
      sheetName = 'Орлого ба Ашиг';
      data = getProfitExportData();
      prefix = 'profit-allocation';
    } else if (activeTab === 'daily') {
      sheetName = 'Өдрийн хөдөлгөөн';
      data = getDailyExportData();
      prefix = 'daily-report';
    } else if (activeTab === 'connectors') {
      sheetName = 'Холбогч бүрээр';
      data = getConnectorsExportData();
      prefix = 'connectors-report';
    } else if (activeTab === 'sessions') {
      sheetName = 'Цэнэглэлтийн лог';
      data = getSessionsExportData();
      prefix = 'charging-sessions';
    }

    if (!data.rows.length) return;

    const wb = XLSX.utils.book_new();
    appendExportSheet(wb, sheetName, data);
    XLSX.writeFile(wb, `${prefix}-${range.from}-to-${range.to}.xlsx`);
  }

  // Per-station Revenue Allocation Report («EV ЦЭНЭГЛЭХ СТАНЦЫН ОРЛОГО ХУВААРИЛАЛТЫН ТАЙЛАН»)
  const [revenueReportLoading, setRevenueReportLoading] = React.useState(false);

  // Manual inputs for the report: dynamic meters (1, 2, 3...; single or 3-tier),
  // meter reading date/time, site owner, recipients, and direct costs.
  const [revenueFormOpen, setRevenueFormOpen] = React.useState(false);
  const [modalTab, setModalTab] = React.useState<'station' | 'meters' | 'split'>('station');
  const [meterDateInput, setMeterDateInput] = React.useState('');
  const [meterTimeInput, setMeterTimeInput] = React.useState('23:59:00');
  const [stationOwnerInput, setStationOwnerInput] = React.useState('');
  const [siteOwnerInput, setSiteOwnerInput] = React.useState('');
  const [lastPeriodEnd, setLastPeriodEnd] = React.useState<string | undefined>(undefined);

  type MeterFormItem = {
    type: 'single' | 'three_tier';
    label: string;
    ctCoefficient: string;
    basePrice: string;
    cosPhiPercent: string;
    capacityChargeFormula: string;
    renewablePerKwh: string;
    dayPrice: string;
    peakPrice: string;
    nightPrice: string;
    peakPowerCoeff: string;
    peakCapacityPrice: string;
    vatPercent: string;
    showAdvanced?: boolean;
    start: string;
    end: string;
    dayStart: string;
    dayEnd: string;
    peakStart: string;
    peakEnd: string;
    nightStart: string;
    nightEnd: string;
  };
  const makeMeter = (idx: number, type: 'single' | 'three_tier' = 'single'): MeterFormItem => ({
    type,
    label: `Тоолуур ${idx + 1}`,
    ctCoefficient: type === 'three_tier' ? '40' : '60',
    basePrice: '278',
    cosPhiPercent: '15',
    capacityChargeFormula: '16275*1.1',
    renewablePerKwh: '23.79',
    dayPrice: '278',
    peakPrice: '417',
    nightPrice: '168',
    peakPowerCoeff: '150',
    peakCapacityPrice: '16275',
    vatPercent: '10',
    showAdvanced: false,
    start: '',
    end: '',
    dayStart: '',
    dayEnd: '',
    peakStart: '',
    peakEnd: '',
    nightStart: '',
    nightEnd: '',
  });
  const [meters, setMeters] = React.useState<MeterFormItem[]>([makeMeter(0, 'single')]);
  const addMeter = () => setMeters((list) => [...list, makeMeter(list.length, 'single')]);
  const removeMeter = (i: number) =>
    setMeters((list) => (list.length > 1 ? list.filter((_, j) => j !== i) : list));
  const updateMeter = (i: number, patch: Partial<MeterFormItem>) =>
    setMeters((list) =>
      list.map((m, j) => {
        if (j !== i) return m;
        const next = { ...m, ...patch };
        if (patch.type && patch.type !== m.type) {
          next.ctCoefficient = patch.type === 'three_tier' ? '40' : '60';
        }
        return next;
      }),
    );

  type RecipientFormItem = { name: string; bank: string; account: string; percent: string };
  const [recipients, setRecipients] = React.useState<RecipientFormItem[]>([]);
  const addRecipient = () =>
    setRecipients((list) => [...list, { name: '', bank: '', account: '', percent: '0' }]);
  const removeRecipient = (i: number) =>
    setRecipients((list) => (list.length > 1 ? list.filter((_, j) => j !== i) : list));
  const updateRecipient = (i: number, patch: Partial<RecipientFormItem>) =>
    setRecipients((list) => list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const [recipientsOpen, setRecipientsOpen] = React.useState(false);

  // Saved Bank Accounts ("Дансны сан") — persisted in MongoDB via /api/reports/bank-accounts
  type SavedBankAccount = {
    id: string;
    name: string;
    bank: string;
    account: string;
  };
  const [savedAccounts, setSavedAccounts] = React.useState<SavedBankAccount[]>([]);
  const [accountsDirOpen, setAccountsDirOpen] = React.useState(false);
  const [newAccName, setNewAccName] = React.useState('');
  const [newAccBank, setNewAccBank] = React.useState('');
  const [newAccNum, setNewAccNum] = React.useState('');

  const addSavedAccount = async () => {
    if (!newAccName.trim() || !newAccNum.trim()) return;
    try {
      const res = await api.post<{ bankAccount: SavedBankAccount }>('reports/bank-accounts', {
        name: newAccName.trim(),
        bank: newAccBank.trim(),
        account: newAccNum.trim(),
      });
      setSavedAccounts((prev) => [...prev, res.bankAccount]);
      setNewAccName('');
      setNewAccBank('');
      setNewAccNum('');
      toast.success('Данс хадгалагдлаа');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Данс хадгалахад алдаа гарлаа');
    }
  };

  const removeSavedAccount = async (id: string) => {
    try {
      await api.del(`reports/bank-accounts/${encodeURIComponent(id)}`);
      setSavedAccounts((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Данс устгахад алдаа гарлаа');
    }
  };

  const saveRecipientToDirectory = async (rc: RecipientFormItem) => {
    if (!rc.name.trim() || !rc.account.trim()) return;
    const exists = savedAccounts.some(
      (a) => a.account.replace(/\s+/g, '') === rc.account.replace(/\s+/g, ''),
    );
    if (exists) {
      toast.info('Энэ данс хадгалагдсан байна');
      return;
    }
    try {
      const res = await api.post<{ bankAccount: SavedBankAccount }>('reports/bank-accounts', {
        name: rc.name.trim(),
        bank: rc.bank.trim(),
        account: rc.account.trim(),
      });
      setSavedAccounts((prev) => [...prev, res.bankAccount]);
      toast.success('Данс амжилттай хадгалагдлаа');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Данс хадгалахад алдаа гарлаа');
    }
  };

  // Saved Station Groups & Presets — persisted in MongoDB via /api/reports/presets
  type StoredPreset = {
    id?: string;
    key: string;
    name?: string;
    isGroup?: boolean;
    stationIds?: string[];
    end?: string;
    meters?: Partial<MeterFormItem>[];
    simCost?: string;
    extraCosts?: ExtraCostInput[];
    stationOwner?: string;
    siteOwner?: string;
    recipients?: RecipientFormItem[];
    lastPeriodEnd?: string;
  };
  type StationGroup = { id: string; key: string; name: string; stationIds: string[] };
  const [presetsByKey, setPresetsByKey] = React.useState<Record<string, StoredPreset>>({});
  const [stationGroups, setStationGroups] = React.useState<StationGroup[]>([]);
  const [activeGroupId, setActiveGroupId] = React.useState<string | null>(null);
  const [reportStationIds, setReportStationIds] = React.useState<string[]>([]);
  const [reportGroupName, setReportGroupName] = React.useState('');

  const [simCostInput, setSimCostInput] = React.useState('5000');
  type ExtraCostInput = { label: string; amount: string; note?: string };
  const [extraCosts, setExtraCosts] = React.useState<ExtraCostInput[]>([]);
  const addExtraCost = () => setExtraCosts((list) => [...list, { label: 'Бусад зардал', amount: '', note: '' }]);
  const updateExtraCost = (i: number, patch: Partial<ExtraCostInput>) =>
    setExtraCosts((list) => list.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const removeExtraCost = (i: number) => setExtraCosts((list) => list.filter((_, j) => j !== i));

  const targetStorageKey = (groupKey: string | null, ids: string[]) => {
    if (groupKey) return groupKey;
    if (ids.length === 1) return `station:${ids[0]}`;
    return `multi:${[...ids].sort().join(',')}`;
  };

  function loadTargetSettings(
    groupKey: string | null,
    ids: string[],
    accountsList: SavedBankAccount[],
    map: Record<string, StoredPreset> = presetsByKey,
  ) {
    const primaryId = ids[0];
    const matchedCp = stationOptions.find((s) => s.id === primaryId || s.cpId === primaryId);
    const matchedClient =
      matchedCp?.client ||
      (matchedCp?.clientId ? clientOptions.find((c) => c.id === matchedCp.clientId) : null);
    const fullClient = matchedClient ? clientOptions.find((c) => c.id === matchedClient.id) : undefined;
    const defaultOwner = matchedClient?.name ?? 'Станц эзэмшигч';
    const clientFee = (matchedClient as { feePercent?: number } | null | undefined)?.feePercent;
    const clientSharePct = clientFee != null ? Math.round((100 - clientFee) * 10) / 10 : 80;

    const key = targetStorageKey(groupKey, ids);
    const saved: Partial<StoredPreset> = ids.length > 0 ? (map[key] ?? {}) : {};

    setStationOwnerInput(saved.stationOwner || defaultOwner);
    setSiteOwnerInput(saved.siteOwner || defaultOwner);
    setLastPeriodEnd(saved.lastPeriodEnd);

    if (Array.isArray(saved.meters) && saved.meters.length > 0) {
      setMeters(
        saved.meters.map((sm, idx) => ({
          ...makeMeter(idx, sm.type === 'three_tier' ? 'three_tier' : 'single'),
          label: sm.label || `Тоолуур ${idx + 1}`,
          ctCoefficient: sm.ctCoefficient || (sm.type === 'three_tier' ? '40' : '60'),
          basePrice: sm.basePrice || '278',
          cosPhiPercent: sm.cosPhiPercent || '15',
          capacityChargeFormula: sm.capacityChargeFormula || '16275*1.1',
          renewablePerKwh: sm.renewablePerKwh || '23.79',
          dayPrice: sm.dayPrice || '278',
          peakPrice: sm.peakPrice || '417',
          nightPrice: sm.nightPrice || '168',
          peakPowerCoeff: sm.peakPowerCoeff || '150',
          peakCapacityPrice: sm.peakCapacityPrice || '16275',
          vatPercent: sm.vatPercent || '10',
          start: sm.end ?? '',
          end: '',
          dayStart: sm.dayEnd ?? '',
          dayEnd: '',
          peakStart: sm.peakEnd ?? '',
          peakEnd: '',
          nightStart: sm.nightEnd ?? '',
          nightEnd: '',
        })),
      );
    } else {
      const m = makeMeter(0, 'single');
      m.start = saved.end ?? '';
      setMeters([m]);
    }

    if (Array.isArray(saved.recipients) && saved.recipients.length > 0) {
      setRecipients(saved.recipients);
    } else {
      const platRemain = Math.round((100 - clientSharePct) * 10) / 10;
      const halfPlat = Math.round((platRemain / 2) * 10) / 10;
      const ownAcc = accountsList[0] ?? {
        name: 'ЖИРКТО ХХК /IT платформ/',
        bank: 'Голомт',
        account: '88001500 2255103877',
      };
      const thirdAcc = accountsList[1] ?? {
        name: 'СЕКУОИА ИНДАСТРИАЛ ХХК /Засвар үйлчилгээ/',
        bank: 'Хаан',
        account: '5111748965',
      };
      setRecipients([
        {
          name: defaultOwner,
          bank: fullClient?.payoutAccount?.bankName ?? '',
          account: fullClient?.payoutAccount?.accountNumber ?? '',
          percent: String(clientSharePct),
        },
        {
          name: ownAcc.name,
          bank: ownAcc.bank,
          account: ownAcc.account,
          percent: String(halfPlat),
        },
        {
          name: thirdAcc.name,
          bank: thirdAcc.bank,
          account: thirdAcc.account,
          percent: String(Math.round((platRemain - halfPlat) * 10) / 10),
        },
      ]);
    }

    setSimCostInput(saved.simCost || '5000');
    setExtraCosts(Array.isArray(saved.extraCosts) ? saved.extraCosts : []);
  }

  async function openRevenueForm() {
    let loadedAccounts: SavedBankAccount[] = [];
    const loadedMap: Record<string, StoredPreset> = {};
    const loadedGroups: StationGroup[] = [];
    try {
      const res = await api.get<{ presets: StoredPreset[]; bankAccounts: SavedBankAccount[] }>('reports/presets');
      loadedAccounts = res.bankAccounts ?? [];
      for (const p of res.presets ?? []) {
        loadedMap[p.key] = p;
        if (p.isGroup) {
          loadedGroups.push({
            id: p.key,
            key: p.key,
            name: p.name || 'Бүлэг',
            stationIds: p.stationIds ?? [],
          });
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Тайлангийн тохиргоо татахад алдаа гарлаа');
    }

    setSavedAccounts(loadedAccounts);
    setPresetsByKey(loadedMap);
    setStationGroups(loadedGroups);

    const initialIds =
      selectedStation !== 'all'
        ? [selectedStation]
        : stationOptions[0]?.id
          ? [stationOptions[0].id]
          : [];
    const matchedGroup =
      selectedStation !== 'all'
        ? loadedGroups.find((g) => g.stationIds.includes(selectedStation) && g.stationIds.length === 1) ?? null
        : null;

    setActiveGroupId(matchedGroup?.key ?? null);
    setReportStationIds(initialIds);
    setReportGroupName(
      matchedGroup?.name ??
        (initialIds.length === 1
          ? (stationOptions.find((s) => s.id === initialIds[0])?.name ?? '')
          : ''),
    );
    setMeterDateInput(range.to);
    setMeterTimeInput('23:59:00');
    loadTargetSettings(matchedGroup?.key ?? null, initialIds, loadedAccounts, loadedMap);
    setModalTab(selectedStation !== 'all' ? 'meters' : 'station');
    setRecipientsOpen(false);
    setAccountsDirOpen(false);
    setRevenueFormOpen(true);
  }

  const selectGroupInModal = (group: StationGroup) => {
    const validIds = group.stationIds.filter((id) => stationOptions.some((s) => s.id === id));
    const ids = validIds.length > 0 ? validIds : group.stationIds;
    setActiveGroupId(group.key);
    setReportStationIds(ids);
    setReportGroupName(group.name);
    loadTargetSettings(group.key, ids, savedAccounts);
  };

  const toggleStationInModal = (stationId: string) => {
    setActiveGroupId(null);
    setReportStationIds((prev) => {
      const next = prev.includes(stationId) ? prev.filter((id) => id !== stationId) : [...prev, stationId];
      if (next.length === 1) {
        setReportGroupName(stationOptions.find((s) => s.id === next[0])?.name ?? '');
      }
      if (next.length > 0) {
        loadTargetSettings(null, next, savedAccounts);
      }
      return next;
    });
  };

  const buildPresetPayload = (
    key: string,
    opts: { isGroup: boolean; name: string; stationIds: string[]; periodEndIso?: string },
  ): StoredPreset => ({
    key,
    name: opts.name,
    isGroup: opts.isGroup,
    stationIds: opts.stationIds,
    end: meters[0]?.end?.trim() ?? '',
    meters: meters.map((m) => ({
      type: m.type,
      label: m.label.trim(),
      ctCoefficient: m.ctCoefficient.trim(),
      basePrice: m.basePrice.trim(),
      cosPhiPercent: m.cosPhiPercent.trim(),
      capacityChargeFormula: m.capacityChargeFormula.trim(),
      renewablePerKwh: m.renewablePerKwh.trim(),
      dayPrice: m.dayPrice.trim(),
      peakPrice: m.peakPrice.trim(),
      nightPrice: m.nightPrice.trim(),
      peakPowerCoeff: m.peakPowerCoeff.trim(),
      peakCapacityPrice: m.peakCapacityPrice.trim(),
      vatPercent: m.vatPercent.trim(),
      end: m.end.trim(),
      dayEnd: m.dayEnd.trim(),
      peakEnd: m.peakEnd.trim(),
      nightEnd: m.nightEnd.trim(),
    })),
    simCost: simCostInput.trim(),
    extraCosts: extraCosts.filter((c) => c.label.trim() || c.amount.trim()),
    stationOwner: stationOwnerInput.trim(),
    siteOwner: siteOwnerInput.trim(),
    recipients,
    lastPeriodEnd: opts.periodEndIso ?? lastPeriodEnd,
  });

  const saveCurrentAsGroup = async () => {
    const name = reportGroupName.trim();
    if (!name || reportStationIds.length === 0) {
      toast.error('Бүлгийн нэр болон станцуудаа сонгоно уу');
      return;
    }
    const existing = activeGroupId ? stationGroups.find((g) => g.key === activeGroupId) : undefined;
    const key = existing?.key ?? `group:${Date.now()}`;
    const payload = buildPresetPayload(key, {
      isGroup: true,
      name,
      stationIds: reportStationIds,
    });
    try {
      const res = await api.put<{ preset: StoredPreset }>('reports/presets', payload);
      const savedPreset = res.preset ?? payload;
      setPresetsByKey((prev) => ({ ...prev, [key]: savedPreset }));
      const updatedGroup: StationGroup = { id: key, key, name, stationIds: reportStationIds };
      setStationGroups((prev) =>
        existing ? prev.map((g) => (g.key === key ? updatedGroup : g)) : [...prev, updatedGroup],
      );
      setActiveGroupId(key);
      toast.success(`«${name}» бүлэг баазад хадгалагдлаа`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Бүлэг хадгалахад алдаа гарлаа');
    }
  };

  const deleteActiveGroup = async () => {
    if (!activeGroupId) return;
    try {
      await api.del(`reports/presets/${encodeURIComponent(activeGroupId)}`);
      setStationGroups((prev) => prev.filter((g) => g.key !== activeGroupId));
      setPresetsByKey((prev) => {
        const copy = { ...prev };
        delete copy[activeGroupId];
        return copy;
      });
      setActiveGroupId(null);
      toast.success('Бүлэг устгагдлаа');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Бүлэг устгахад алдаа гарлаа');
    }
  };

  const parseNum = (s: string) => {
    const n = Number(s.replace(/[\s,]/g, ''));
    return s.trim() !== '' && Number.isFinite(n) ? n : undefined;
  };
  const simCost = parseNum(simCostInput);
  const extraCostItems = extraCosts
    .map((c) => ({ label: c.label.trim(), amount: parseNum(c.amount) ?? 0, note: c.note?.trim() || undefined }))
    .filter((c) => c.label || c.amount);

  const meterErrors = meters.map((m) => {
    if (m.type === 'single') {
      const s = parseNum(m.start);
      const e = parseNum(m.end);
      return s != null && e != null && e < s ? 'Эцсийн заалт эхний заалтаас бага байж болохгүй' : undefined;
    }
    const pairs: [string, string, string][] = [
      ['Өдөр', m.dayStart, m.dayEnd],
      ['Оргил', m.peakStart, m.peakEnd],
      ['Шөнө', m.nightStart, m.nightEnd],
    ];
    for (const [lbl, sStr, eStr] of pairs) {
      const s = parseNum(sStr);
      const e = parseNum(eStr);
      if (s != null && e != null && e < s) return `${lbl}: эцсийн заалт эхний заалтаас бага байна`;
    }
    return undefined;
  });
  const meterError = meterErrors.find(Boolean);

  const recipientTotalPct = recipients.reduce((acc, r) => acc + (parseNum(r.percent) ?? 0), 0);
  const recipientError =
    recipients.length > 0 && Math.abs(recipientTotalPct - 100) > 0.05
      ? `Хуваарилалтын нийлбэр 100% байх ёстой (одоо ${round2(recipientTotalPct)}%)`
      : undefined;

  const totalPreviewKwh = meters.reduce((acc, m) => {
    const ct = parseNum(m.ctCoefficient) ?? (m.type === 'three_tier' ? 40 : 60);
    if (m.type === 'single') {
      const s = parseNum(m.start);
      const e = parseNum(m.end);
      if (s != null && e != null && e >= s) return acc + (e - s) * ct * 1.025;
      return acc;
    }
    const d = Math.max(0, (parseNum(m.dayEnd) ?? 0) - (parseNum(m.dayStart) ?? 0));
    const p = Math.max(0, (parseNum(m.peakEnd) ?? 0) - (parseNum(m.peakStart) ?? 0));
    const n = Math.max(0, (parseNum(m.nightEnd) ?? 0) - (parseNum(m.nightStart) ?? 0));
    return acc + (d + p + n) * ct;
  }, 0);

  const [savingPreset, setSavingPreset] = React.useState(false);

  const saveOnlyToDb = async () => {
    if (reportStationIds.length === 0) {
      toast.error('Станц эсвэл бүлэг сонгоно уу');
      return;
    }
    if (meterError || recipientError) {
      toast.error(meterError || recipientError || 'Оруулсан утгаа шалгана уу');
      return;
    }
    setSavingPreset(true);
    try {
      const key = targetStorageKey(activeGroupId, reportStationIds);
      const isGroup = Boolean(activeGroupId);
      const payload = buildPresetPayload(key, {
        isGroup,
        name: reportGroupName.trim() || (isGroup ? 'Бүлэг' : ''),
        stationIds: reportStationIds,
      });
      const res = await api.put<{ preset: StoredPreset }>('reports/presets', payload);
      setPresetsByKey((prev) => ({ ...prev, [key]: res.preset ?? payload }));
      toast.success('Тохиргоо баазад амжилттай хадгалагдлаа');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Хадгалахад алдаа гарлаа');
    } finally {
      setSavingPreset(false);
    }
  };

  async function submitRevenueForm(e: React.FormEvent) {
    e.preventDefault();
    if (meterError || recipientError) return;

    const reportMeters: RevenueReportMeter[] = meters.map((m) => {
      const ct = parseNum(m.ctCoefficient);
      if (m.type === 'three_tier') {
        const vatPct = parseNum(m.vatPercent);
        return {
          type: 'three_tier',
          label: m.label.trim() || undefined,
          ctCoefficient: ct,
          dayPrice: parseNum(m.dayPrice),
          peakPrice: parseNum(m.peakPrice),
          nightPrice: parseNum(m.nightPrice),
          peakPowerCoeff: parseNum(m.peakPowerCoeff),
          peakCapacityPrice: parseNum(m.peakCapacityPrice),
          vatRate: vatPct != null ? vatPct / 100 : undefined,
          dayStart: parseNum(m.dayStart),
          dayEnd: parseNum(m.dayEnd),
          peakStart: parseNum(m.peakStart),
          peakEnd: parseNum(m.peakEnd),
          nightStart: parseNum(m.nightStart),
          nightEnd: parseNum(m.nightEnd),
        };
      }
      const cosPct = parseNum(m.cosPhiPercent);
      return {
        type: 'single',
        label: m.label.trim() || undefined,
        ctCoefficient: ct,
        basePrice: parseNum(m.basePrice),
        cosPhiLoss: cosPct != null ? cosPct / 100 : undefined,
        capacityChargeFormula: m.capacityChargeFormula.trim() || undefined,
        renewablePerKwh: parseNum(m.renewablePerKwh),
        startReading: parseNum(m.start),
        endReading: parseNum(m.end),
      };
    });

    const reportRecipients: RevenueReportRecipient[] = recipients
      .filter((r) => r.name.trim())
      .map((r) => ({
        name: r.name.trim(),
        bank: r.bank.trim(),
        account: r.account.trim(),
        share: (parseNum(r.percent) ?? 0) / 100,
      }));

    const result = await handleDownloadRevenueReport({
      meters: reportMeters,
      meterDate: meterDateInput.trim() || undefined,
      meterTime: meterTimeInput.trim() || undefined,
      stationOwner: stationOwnerInput.trim() || undefined,
      siteOwner: siteOwnerInput.trim() || undefined,
      recipients: reportRecipients.length ? reportRecipients : undefined,
      periodStartOverride: lastPeriodEnd,
      simCost,
      extraCosts: extraCostItems,
    });
    if (result.ok) {
      const key = targetStorageKey(activeGroupId, reportStationIds);
      const isGroup = Boolean(activeGroupId);
      const payload = buildPresetPayload(key, {
        isGroup,
        name: reportGroupName.trim() || (isGroup ? 'Бүлэг' : ''),
        stationIds: reportStationIds,
        periodEndIso: result.periodEndIso ?? lastPeriodEnd,
      });
      try {
        await api.put('reports/presets', payload);
        setPresetsByKey((prev) => ({ ...prev, [key]: payload }));
      } catch {
        // Excel already downloaded; preset save failure shouldn't block closing
      }
      setRevenueFormOpen(false);
    }
  }

  async function handleDownloadRevenueReport(inputs: {
    meters?: RevenueReportMeter[];
    meterDate?: string;
    meterTime?: string;
    stationOwner?: string;
    siteOwner?: string;
    recipients?: RevenueReportRecipient[];
    periodStartOverride?: string;
    simCost?: number;
    extraCosts?: { label: string; amount: number; note?: string }[];
  }): Promise<{ ok: boolean; periodEndIso?: string }> {
    const ids = reportStationIds.length > 0 ? reportStationIds : selectedStation !== 'all' ? [selectedStation] : [];
    if (ids.length === 0) {
      toast.error('Станц эсвэл бүлэг сонгоно уу');
      return { ok: false };
    }
    setRevenueReportLoading(true);
    try {
      const exportsList = await Promise.all(
        ids.map((id) =>
          fetcher<StationSessionsExport>(
            apiUrl('reports/sessions-export', {
              chargePointId: id,
              from: rangeStart(range.from),
              to: rangeEnd(range.to),
            }),
          ),
        ),
      );

      const isMulti = exportsList.length > 1;
      let sessions = exportsList.flatMap((rep) =>
        rep.sessions.map((s) => ({
          ...s,
          stationLabel: isMulti ? (rep.station.name || rep.station.cpId) : undefined,
        })),
      );
      sessions.sort((a, b) => a.startTimestamp.localeCompare(b.startTimestamp));

      // Filter sessions up to meter reading cutoff (if specified)
      let periodEndIso: string | undefined;
      if (inputs.meterDate) {
        const tStr = inputs.meterTime || '23:59:59';
        const cutoff = new Date(`${inputs.meterDate}T${tStr}`);
        if (!Number.isNaN(cutoff.getTime())) {
          const cutoffMs = cutoff.getTime();
          sessions = sessions.filter((s) => {
            const ts = new Date(s.stopTimestamp || s.startTimestamp).getTime();
            return Number.isNaN(ts) || ts <= cutoffMs;
          });
          const stops = sessions
            .map((s) => s.stopTimestamp || s.startTimestamp)
            .filter(Boolean)
            .sort();
          periodEndIso = stops.at(-1) ?? cutoff.toISOString();
        }
      }

      const primary = exportsList[0];
      const st = isMulti
        ? {
            ...primary.station,
            name: reportGroupName.trim() || exportsList.map((e) => e.station.name || e.station.cpId).join(' + '),
            cpId: exportsList.map((e) => e.station.cpId).join(', '),
          }
        : primary.station;

      const matchedCp = stationOptions.find((s) => s.id === ids[0] || s.cpId === ids[0]);
      const matchedClient =
        primary.client ||
        matchedCp?.client ||
        (matchedCp?.clientId ? clientOptions.find((c) => c.id === matchedCp.clientId) : null);

      const fullClient = matchedClient ? clientOptions.find((c) => c.id === matchedClient.id) : undefined;
      const payoutAccount =
        fullClient?.payoutAccount ?? (data?.client?.id === matchedClient?.id ? data?.client?.payoutAccount : null);

      const platformKwh = round2(sessions.reduce((a, s) => a + (s.energyKwh || 0), 0));
      const grossRevenue = round2(sessions.reduce((a, s) => a + (s.cost || 0), 0));

      const params: RevenueReportParams = {
        station: st,
        client: matchedClient
          ? {
              id: matchedClient.id,
              name: inputs.stationOwner || matchedClient.name,
              feePercent: (matchedClient as { feePercent?: number }).feePercent,
              payoutAccount,
            }
          : inputs.stationOwner
            ? { name: inputs.stationOwner }
            : null,
        siteOwnerName: inputs.siteOwner,
        from: range.from,
        to: range.to,
        periodStartOverride: inputs.periodStartOverride,
        periodEndOverride: periodEndIso,
        sessionsCount: sessions.length,
        platformKwh,
        grossRevenue,
        meters: inputs.meters,
        meterDate: inputs.meterDate,
        meterTime: inputs.meterTime,
        recipients: inputs.recipients,
        otherDirectCosts: inputs.simCost,
        extraCosts: inputs.extraCosts,
      };

      const wb = await buildStationRevenueWorkbook(params, sessions);
      await downloadWorkbook(wb, revenueReportFileName(params));
      toast.success('Орлого хуваарилалтын Excel тайлан амжилттай татагдлаа');
      return { ok: true, periodEndIso };
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Тайлан татахад алдаа гарлаа');
      return { ok: false };
    } finally {
      setRevenueReportLoading(false);
    }
  }

  // Full per-station Excel: every session (no 500-row cap) with driver, payment and e-barimt info.
  const [stationExporting, setStationExporting] = React.useState(false);

  async function exportStationDetailExcel() {
    if (selectedStation === 'all') return;
    setStationExporting(true);
    try {
      const rep = await fetcher<StationSessionsExport>(
        apiUrl('reports/sessions-export', {
          chargePointId: selectedStation,
          from: rangeStart(range.from),
          to: rangeEnd(range.to),
        }),
      );
      if (!rep.sessions.length) {
        toast.info('Сонгосон хугацаанд цэнэглэлт алга');
        return;
      }

      const wb = XLSX.utils.book_new();
      const addSheet = (name: string, rows: ExportCell[][]) =>
        XLSX.utils.book_append_sheet(wb, buildSheet(rows), name);
      const st = rep.station;
      const t = rep.totals;
      const s = rep.sessions;
      const r2 = round2;
      const sum = (f: (x: (typeof s)[number]) => number | null | undefined) =>
        r2(s.reduce((a, x) => a + (f(x) ?? 0), 0));
      const minuteLabel = (m?: number) =>
        m == null ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

      // 1. Summary
      addSheet('Хураангуй', [
        ['Станцын нэр', st.name],
        ['Станц ID', st.cpId],
        ['Хаяг', st.address],
        ['Үйлдвэрлэгч / Загвар', [st.vendor, st.model].filter(Boolean).join(' ')],
        ['Серийн дугаар', st.serialNumber],
        ['Хугацаа', `${range.from} — ${range.to}`],
        ['Татсан огноо', formatDateTime(new Date())],
        [],
        ['Цэнэглэлтийн тоо', t.sessionsCount],
        ['Жолоочийн тоо', t.driversCount],
        ['Нийт эрчим хүч (кВтц)', t.energyKwh],
        ['Нийт дүн (₮)', t.gross],
        ['Нийт цэнэглэсэн хугацаа (мин)', s.reduce((a, x) => a + (x.durationMin ?? 0), 0)],
        ['Дундаж эрчим хүч / цэнэглэлт (кВтц)', r2(t.energyKwh / t.sessionsCount)],
        ['Дундаж дүн / цэнэглэлт (₮)', r2(t.gross / t.sessionsCount)],
        [],
        ['Үндсэн тариф (₮/кВтц)', st.tariffPerKwh],
        ...st.tariffZones.map((z) => [
          `${z.name ?? 'Бүс'} (${minuteLabel(z.startMinute)}–${minuteLabel(z.endMinute)})`,
          z.tariffPerKwh ?? '',
        ]),
        ...(rep.contactsMasked ? [[], ['Тайлбар', 'Жолоочийн холбоо барих мэдээллийг нууцалсан']] : []),
      ]);

      // 2. Every session, with a footer total row
      addSheet('Цэнэглэлтүүд', [
        [
          '№', 'Цэнэглэлтийн дугаар', 'Буу', 'Эхэлсэн', 'Дууссан', 'Зарцуулсан хугацаа (мин)',
          'Жолооч', 'Утас', 'И-мэйл', 'Төрөл', 'Карт / ID Tag', 'Машин', 'VIN', 'Батерей (кВтц)',
          'Тоолуур эхлэл (Втц)', 'Тоолуур төгсгөл (Втц)', 'Эрчим хүч (кВтц)', 'Дундаж чадал (кВт)',
          'SoC эхлэл %', 'SoC төгсгөл %', 'Тариф (₮/кВтц)', 'Дүн (₮)',
          'Төлбөрийн хэлбэр', 'Хэтэвчээс (₮)', 'Үлдэгдэл (₮)',
          'Төлбөрийн хэрэгсэл', 'Төлбөрийн төлөв', 'Төлсөн (₮)', 'Буцаалт (₮)',
          'И-баримт', 'И-баримт ID', 'Зогсоосон шалтгаан', 'Алсаас эхлүүлсэн', 'Станцын алдаа',
          'Станцын алдааны код', 'Алдааны тайлбар',
        ],
        ...s.map((x, i) => [
          i + 1, x.id, `Буу ${connectorLetter(x.connectorId)}`, formatDateTime(x.startTimestamp),
          formatDateTime(x.stopTimestamp), x.durationMin, x.driverName, x.driverPhone, x.driverEmail,
          x.driverType, x.idTag, x.vehicle, x.vehicleVin, x.vehicleBatteryKwh, x.meterStartWh,
          x.meterStopWh, x.energyKwh, x.avgPowerKw, x.startSocPercent, x.endSocPercent, x.tariffPerKwh,
          x.cost, paymentMethodLabel(x), x.walletPaid ?? 0, x.balanceAfter ?? '',
          x.paymentProvider, x.paymentStatus, x.paidAmount,
          x.refundAmount, x.ebarimtStatus, x.ebarimtReceiptId, x.stopReason, x.startedRemotely ? 'Тийм' : 'Үгүй',
          x.stationError, x.stationErrorVendorCode ?? '', x.stationErrorTitle ?? '',
        ]),
        [],
        [
          'НИЙТ', `${t.sessionsCount} цэнэглэлт`, '', '', '', sum((x) => x.durationMin), `${t.driversCount} жолооч`,
          '', '', '', '', '', '', '', '', '', t.energyKwh, '', '', '', '', t.gross,
          '', sum((x) => x.walletPaid), '',
          '', '', sum((x) => x.paidAmount), sum((x) => x.refundAmount),
        ],
      ]);

      // Payment method breakdown
      const byMethod = new Map<string, { n: number; kwh: number; gross: number }>();
      for (const x of s) {
        const key = paymentMethodLabel(x);
        const d = byMethod.get(key) ?? { n: 0, kwh: 0, gross: 0 };
        d.n += 1;
        d.kwh += x.energyKwh;
        d.gross += x.cost;
        byMethod.set(key, d);
      }
      addSheet('Төлбөрийн хэлбэр', [
        ['Төлбөрийн хэлбэр', 'Цэнэглэлт', 'Эрчим хүч (кВтц)', 'Дүн (₮)'],
        ...[...byMethod.entries()]
          .sort((a, b) => b[1].gross - a[1].gross)
          .map(([k, d]) => [k, d.n, r2(d.kwh), r2(d.gross)]),
        [],
        ['НИЙТ', t.sessionsCount, t.energyKwh, t.gross],
      ]);

      // 3. Per driver
      const byDriver = new Map<string, { name: string; phone: string; type: string; vehicle: string; n: number; kwh: number; gross: number; first: string; last: string }>();
      for (const x of s) {
        const d = byDriver.get(x.idTag) ?? {
          name: x.driverName, phone: x.driverPhone, type: x.driverType, vehicle: x.vehicle,
          n: 0, kwh: 0, gross: 0, first: x.startTimestamp, last: x.startTimestamp,
        };
        d.n += 1;
        d.kwh += x.energyKwh;
        d.gross += x.cost;
        if (x.vehicle && !d.vehicle) d.vehicle = x.vehicle;
        if (x.startTimestamp < d.first) d.first = x.startTimestamp;
        if (x.startTimestamp > d.last) d.last = x.startTimestamp;
        byDriver.set(x.idTag, d);
      }
      addSheet('Жолоочоор', [
        ['№', 'Карт / ID Tag', 'Жолооч', 'Утас', 'Төрөл', 'Машин', 'Цэнэглэлт', 'Эрчим хүч (кВтц)', 'Дүн (₮)', 'Анхны', 'Сүүлийн'],
        ...[...byDriver.entries()]
          .sort((a, b) => b[1].kwh - a[1].kwh)
          .map(([tag, d], i) => [
            i + 1, tag, d.name, d.phone, d.type, d.vehicle, d.n, r2(d.kwh), r2(d.gross),
            formatDateTime(d.first), formatDateTime(d.last),
          ]),
        [],
        ['НИЙТ', `${byDriver.size} жолооч`, '', '', '', '', t.sessionsCount, t.energyKwh, t.gross],
      ]);

      // 4. Per day (local time)
      const byDay = new Map<string, { n: number; kwh: number; gross: number }>();
      for (const x of s) {
        const day = formatDateTime(x.stopTimestamp ?? x.startTimestamp).slice(0, 10);
        const d = byDay.get(day) ?? { n: 0, kwh: 0, gross: 0 };
        d.n += 1;
        d.kwh += x.energyKwh;
        d.gross += x.cost;
        byDay.set(day, d);
      }
      addSheet('Өдрөөр', [
        ['Огноо', 'Цэнэглэлт', 'Эрчим хүч (кВтц)', 'Дүн (₮)'],
        ...[...byDay.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([day, d]) => [day, d.n, r2(d.kwh), r2(d.gross)]),
        [],
        ['НИЙТ', t.sessionsCount, t.energyKwh, t.gross],
      ]);

      const safeName = (st.cpId || 'station').replace(/[^\w-]+/g, '_');
      XLSX.writeFile(wb, `eplug-${safeName}-${range.from}-to-${range.to}.xlsx`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Тайлан татахад алдаа гарлаа');
    } finally {
      setStationExporting(false);
    }
  }

  return (
    <div className="space-y-4">

      <StatGrid min="11rem">
        <StatCard label="Нийт борлуулалт (брутто)" value={formatMoney(totals?.gross)} sub="Жолоочийн төлсөн нийт" icon={Coins} tone="brand" />
        <StatCard label="Хэрэглэгчийн цэвэр орлого" value={formatMoney(totals?.net)} sub="Шимтгэл хассан дүн" icon={User} tone="ok" />
        <StatCard
          label="Eplug үйлчилгээний шимтгэл"
          value={formatMoney(totals?.fee)}
          sub={`${avgFeePercent}% үйлчилгээний хувь`}
          icon={ShieldCheck}
          tone="info"
        />
        <StatCard
          label="Нийлүүлсэн эрчим хүч"
          value={`${formatNumber(totals?.energyKwh, 2)} кВтц`}
          sub="Сонгосон хугацаанд"
          icon={Zap}
          tone="warn"
        />
        <StatCard
          label="Төлбөрийн үлдэгдэл"
          value={formatMoney(totals?.outstanding ?? totals?.net ?? 0)}
          sub="Шилжүүлэх боломжтой"
          icon={CreditCard}
          tone="idle"
        />
      </StatGrid>

      {byPaymentMethod.length > 0 && (
        <Card className="p-3">
          <div className="flex items-center gap-2 mb-2">
            <Wallet className="h-3.5 w-3.5 text-[var(--color-fg-muted)]" />
            <span className="text-xs font-semibold text-[var(--color-fg)]">Төлбөрийн хэлбэрээр</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {byPaymentMethod.map((m) => (
              <div
                key={m.method}
                className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/40 px-2.5 py-1.5"
              >
                <PaymentMethodBadge session={{ paymentMethod: m.method }} />
                <span className="text-[11px] text-[var(--color-fg-muted)]">{formatNumber(m.sessionsCount)} удаа</span>
                <span className="font-mono text-xs font-semibold text-[var(--color-fg)]">{formatMoney(m.gross)}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <PageToolbar>
          <DateRangePicker
            className="w-full sm:w-auto min-w-[15rem]"
            value={range}
            onChange={(r) => {
              setRange(
                r.from || r.to
                  ? { from: r.from || r.to, to: r.to || r.from }
                  : currentMonthRange(),
              );
            }}
            aria-label="Тайлангийн хугацаа"
          />

          <Select
            value={selectedStation}
            onChange={(e) => setSelectedStation(e.target.value)}
            className="h-9 w-full sm:w-44 text-xs font-medium"
            aria-label="Бүх станц"
          >
            <option value="all">Бүх станц</option>
            {stationOptions.map((cp) => (
              <option key={cp.id} value={cp.id}>
                {cp.name || cp.cpId}
              </option>
            ))}
          </Select>

          {!isClient && clientOptions.length > 0 && (
            <Select
              value={selectedClient}
              onChange={(e) => setSelectedClient(e.target.value)}
              className="h-9 w-full sm:w-40 text-xs font-medium"
              aria-label="Харилцагч шүүх"
            >
              <option value="all">Бүх харилцагч</option>
              {clientOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
      </PageToolbar>

      {/* 3. Tabs & Table Card directly below resized dashboard */}
      <Card>
        {/* Navigation Tabs */}
        <div className="flex border-b border-[var(--color-border)] px-3 sm:px-4 bg-[var(--color-surface)]/60 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('profit')}
            className={cn(
              'py-2.5 px-3 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap',
              activeTab === 'profit'
                ? 'border-emerald-500 text-emerald-500 font-semibold'
                : 'border-transparent text-[var(--color-fg-muted)] hover:text-[var(--color-fg)]',
            )}
          >
            <Coins className="h-3.5 w-3.5" />
            Орлого ба Ашиг ({stations.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('stations')}
            className={cn(
              'py-2.5 px-3 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap',
              activeTab === 'stations'
                ? 'border-emerald-500 text-emerald-500 font-semibold'
                : 'border-transparent text-[var(--color-fg-muted)] hover:text-[var(--color-fg)]',
            )}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Станцын тайлан ({rawStations.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('daily')}
            className={cn(
              'py-2.5 px-3 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap',
              activeTab === 'daily'
                ? 'border-emerald-500 text-emerald-500 font-semibold'
                : 'border-transparent text-[var(--color-fg-muted)] hover:text-[var(--color-fg)]',
            )}
          >
            <Calendar className="h-3.5 w-3.5" />
            Өдрийн хөдөлгөөн ({daily.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('connectors')}
            className={cn(
              'py-2.5 px-3 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap',
              activeTab === 'connectors'
                ? 'border-emerald-500 text-emerald-500 font-semibold'
                : 'border-transparent text-[var(--color-fg-muted)] hover:text-[var(--color-fg)]',
            )}
          >
            <Plug className="h-3.5 w-3.5" />
            Холбогч бүрээр ({connectors.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sessions')}
            className={cn(
              'py-2.5 px-3 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap',
              activeTab === 'sessions'
                ? 'border-emerald-500 text-emerald-500 font-semibold'
                : 'border-transparent text-[var(--color-fg-muted)] hover:text-[var(--color-fg)]',
            )}
          >
            <TrendingUp className="h-3.5 w-3.5" />
            Цэнэглэлтийн лог ({sessions.length})
          </button>
        </div>

        {sessionsTruncated && (
          <div className="mx-3 mt-3 rounded-lg border border-[var(--color-warn)]/40 bg-[var(--color-warn-soft)] px-3 py-2 text-[11px] text-[var(--color-warn)]">
            Хугацаанд {formatNumber(totals?.sessionsCount)} цэнэглэлт байгаа тул сүүлийн {formatNumber(sessions.length)}-г
            харууллаа. Бүтэн түүхийг станц сонгоод &quot;Станцын дэлгэрэнгүй Excel&quot;-ээр татна уу.
          </div>
        )}

        {/* Sub-toolbar: Search, Date quick chips, and Excel export */}
        <div className="p-2.5 sm:p-3 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[16rem]">
            {/* Search Box */}
            <div className="relative flex-1 min-w-[14rem] max-w-sm">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-fg-subtle)]" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Станцын нэр, байршил, ID-аар хайх..."
                className="h-8 pl-8 pr-7 text-xs w-full"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--color-fg-subtle)] hover:text-[var(--color-fg)]"
                  aria-label="Цэвэрлэх"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            {/* Date preset chips */}
            <div className="hidden sm:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRange(todayRange())}
                className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-[var(--color-surface-2)] hover:bg-[var(--color-border)] text-[var(--color-fg-muted)] transition-colors border border-[var(--color-border)]"
              >
                Өнөөдөр
              </button>
              <button
                type="button"
                onClick={() => setRange(last7DaysRange())}
                className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-[var(--color-surface-2)] hover:bg-[var(--color-border)] text-[var(--color-fg-muted)] transition-colors border border-[var(--color-border)]"
              >
                Сүүлийн 7 хоног
              </button>
              <button
                type="button"
                onClick={() => setRange(currentMonthRange())}
                className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-[var(--color-surface-2)] hover:bg-[var(--color-border)] text-[var(--color-fg-muted)] transition-colors border border-[var(--color-border)]"
              >
                Энэ сар
              </button>
              <button
                type="button"
                onClick={() => setRange(lastMonthRange())}
                className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-[var(--color-surface-2)] hover:bg-[var(--color-border)] text-[var(--color-fg-muted)] transition-colors border border-[var(--color-border)]"
              >
                Өнгөрсөн сар
              </button>
            </div>
          </div>

          {/* Export Action Buttons */}
          <div className="flex flex-wrap items-center gap-1.5 ml-auto">
            {/* Active Tab Excel Export */}
            <Button
              variant="primary"
              size="sm"
              onClick={exportActiveTabExcel}
              disabled={
                activeTab === 'profit'
                  ? !stations.length
                  : activeTab === 'stations'
                    ? !rawStations.length
                    : activeTab === 'daily'
                      ? !daily.length
                      : activeTab === 'connectors'
                        ? !connectors.length
                        : !sessions.length
              }
              className="text-xs h-8 font-medium gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
              title={`${
                activeTab === 'profit'
                  ? 'Орлого ба Ашиг'
                  : activeTab === 'stations'
                    ? 'Станцын тайлан'
                    : activeTab === 'daily'
                      ? 'Өдрийн хөдөлгөөн'
                      : activeTab === 'connectors'
                        ? 'Холбогч бүрээр'
                        : 'Цэнэглэлтийн лог'
              }-г Excel (.xlsx) татах`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Excel татах
            </Button>

            {/* Full per-station export with drivers */}
            <Button
              variant="secondary"
              size="sm"
              onClick={exportStationDetailExcel}
              disabled={selectedStation === 'all' || stationExporting}
              className="text-xs h-8 font-medium gap-1"
              title={
                selectedStation === 'all'
                  ? 'Эхлээд станц сонгоно уу'
                  : 'Сонгосон станцын бүх цэнэглэлт, жолоочийн мэдээлэл, төлбөрийг Excel-ээр татах'
              }
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {stationExporting ? 'Бэлдэж байна…' : 'Станцын дэлгэрэнгүй Excel'}
            </Button>

            {/* Station Revenue Allocation Report */}
            <Button
              variant="secondary"
              size="sm"
              onClick={openRevenueForm}
              disabled={revenueReportLoading}
              className="text-xs h-8 font-medium gap-1 transition-all border-emerald-500/50 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 font-semibold shadow-xs"
              title="Станц эсвэл бүлэг (нэгдсэн) орлого хуваарилалтын тайлан татах (.xlsx)"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" />
              {revenueReportLoading ? 'Бэлдэж байна…' : 'Тайлан'}
            </Button>
          </div>
        </div>

        {/* TAB 0: Орлого ба Ашиг (Profit & Investment Split across all / filtered stations) */}
        {activeTab === 'profit' && (
          <ProfitAllocationTab
            stations={stations}
            isLoading={isLoading}
            configs={profitConfigs}
            onSaveConfig={saveProfitConfig}
          />
        )}

        {/* TAB 1: Станцын тайлан Table with № and inline drilldown */}
        {activeTab === 'stations' && (
          <>
            {/* Desktop Table View */}
            <div className="hidden md:block">
              <TableWrap>
                <Table>
                  <THead>
                    <tr>
                      <TH className="w-10 text-center">№</TH>
                      <TH>Станц / Байршил</TH>
                      <TH className="text-center">Цэнэглэлт</TH>
                      <TH className="text-right">Эрчим хүч (кВтц)</TH>
                      <TH className="text-right">Тариф (₮/кВтц)</TH>
                      <TH className="text-right">Борлуулалт (₮)</TH>
                      <TH className="text-right">Шимтгэл (₮)</TH>
                      <TH className="text-right">Цэвэр орлого (₮)</TH>
                      <TH className="text-center">Тооцох томьёо</TH>
                    </tr>
                  </THead>
                  <TBody>
                    {isLoading && !data ? (
                      <TableLoading colSpan={9} />
                    ) : error ? (
                      <TableEmpty colSpan={9}>Алдаа гарлаа: {String(error)}</TableEmpty>
                    ) : stations.length === 0 ? (
                      <TableEmpty colSpan={9}>
                        Сонгосон хугацаанд дууссан цэнэглэлтийн өгөгдөл олдсонгүй.
                      </TableEmpty>
                    ) : (
                      stations.map((s, idx) => {
                        const isExpanded = !!expandedStationIds[s.chargePointId];
                        const stationSessions = s.sessions ?? [];

                        return (
                          <React.Fragment key={s.chargePointId}>
                            <TR
                              className={cn(
                                'cursor-pointer transition-colors',
                                isExpanded
                                  ? 'bg-emerald-500/5 hover:bg-emerald-500/10'
                                  : 'hover:bg-[var(--color-surface-2)]/60',
                              )}
                              onClick={() => toggleStationExpand(s.chargePointId)}
                            >
                              {/* Row Number */}
                              <TD className="w-10 text-center font-mono text-xs text-[var(--color-fg-subtle)]">
                                {idx + 1}
                              </TD>

                              {/* Station / Location (Only name, left-aligned, start from the same position) */}
                              <TD align="left">
                                <div className="flex items-center gap-1.5 text-left">
                                  <button
                                    type="button"
                                    className="p-0.5 rounded text-[var(--color-fg-subtle)] hover:text-[var(--color-fg)] shrink-0"
                                    aria-label="Цэнэглэлтүүдийг дэлгэрүүлэх"
                                  >
                                    {isExpanded ? (
                                      <ChevronDown className="h-3.5 w-3.5 text-emerald-500" />
                                    ) : (
                                      <ChevronRight className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                  <span
                                    className="font-medium text-xs text-[var(--color-fg)] truncate"
                                    title={s.address ? `${s.name} (${s.address})` : s.name}
                                  >
                                    {s.name}
                                  </span>
                                </div>
                              </TD>

                              {/* Sessions Count */}
                              <TD align="center" className="text-center font-medium">
                                <span className="inline-flex items-center justify-center rounded-full bg-[var(--color-surface-2)] px-2 py-0.5 text-xs font-semibold text-[var(--color-fg)]">
                                  {formatNumber(s.sessionsCount)}
                                </span>
                              </TD>

                              {/* Energy (kWh) */}
                              <TD className="text-right font-mono text-xs">
                                {formatNumber(s.energyKwh, 2)} кВтц
                              </TD>

                              {/* Tariff */}
                              <TD className="text-right font-mono text-xs text-[var(--color-fg-muted)]">
                                {s.tariffPerKwh ? `${formatNumber(s.tariffPerKwh)} ₮` : 'Хуваарьт'}
                              </TD>

                              {/* Gross (Each station's own charged amount!) */}
                              <TD align="right" className="text-right font-mono text-xs font-normal text-[var(--color-fg)] px-3">
                                {formatAmount(s.gross)}
                              </TD>

                              {/* Fee Amount (Each station's own fee) */}
                              <TD align="right" className="text-right font-mono text-xs text-blue-500 font-normal px-3">
                                {formatAmount(s.feeAmount)}
                                <span className="text-[10px] text-[var(--color-fg-subtle)] ml-1">
                                  ({s.feePercent}%)
                                </span>
                              </TD>

                              {/* Net Revenue (Each station's own client net) */}
                              <TD align="right" className="text-right font-mono text-xs font-normal text-emerald-600 dark:text-emerald-400 px-3">
                                {formatAmount(s.clientNet)}
                              </TD>

                              {/* Calculation Formula */}
                              <TD className="text-center text-[10px] font-mono text-[var(--color-fg-muted)]">
                                <span className="rounded bg-[var(--color-surface-2)] px-1.5 py-0.5 border border-[var(--color-border)]">
                                  {formatAmount(s.gross)} - {formatAmount(s.feeAmount)} = {formatAmount(s.clientNet)}
                                </span>
                              </TD>
                            </TR>

                            {/* INLINE DRILLDOWN: Individual sessions for this station */}
                            {isExpanded && (
                              <TR className="bg-[var(--color-bg)]/80 border-b border-[var(--color-border)]">
                                <TD colSpan={9} className="p-3 sm:p-5">
                                  <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 space-y-3 shadow-inner">
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] pb-2.5">
                                      <div className="flex items-center gap-2">
                                        <div className="flex h-6 w-6 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-500">
                                          <TrendingUp className="h-3.5 w-3.5" />
                                        </div>
                                        <span className="text-xs font-bold text-[var(--color-fg)]">
                                          &quot;{s.name}&quot; станцын цэнэглэлтүүд ({stationSessions.length})
                                        </span>
                                      </div>
                                      <span className="text-[11px] text-[var(--color-fg-muted)]">
                                        Нийт {formatMoney(s.gross)} борлуулалтын нарийвчилсан задаргаа
                                      </span>
                                    </div>

                                    {stationSessions.length === 0 ? (
                                      <div className="py-6 text-center text-xs text-[var(--color-fg-subtle)]">
                                        Энэ хугацаанд цэнэглэлт бүртгэгдээгүй байна.
                                      </div>
                                    ) : (
                                      <div className="overflow-auto max-h-[28rem] overscroll-contain rounded-lg border border-[var(--color-border)]">
                                        <table className="w-full text-left text-xs border-collapse">
                                          <thead>
                                            <tr className="sticky top-0 z-10 border-b border-[var(--color-border)] text-[11px] text-[var(--color-fg-subtle)] font-medium bg-[var(--color-surface)] shadow-[0_1px_0_var(--color-border)]">
                                              <th className="py-1.5 px-2.5 w-10 text-center border-r border-[var(--color-border)]">№</th>
                                              <th className="text-center py-1.5 px-2.5 border-r border-[var(--color-border)]">Цэнэглэлтийн дугаар</th>
                                              <th className="text-center py-1.5 px-2.5 border-r border-[var(--color-border)]">Холбогч</th>
                                              <th className="text-center py-1.5 px-2.5 border-r border-[var(--color-border)]">Утас</th>
                                              <th className="text-center py-1.5 px-2.5 border-r border-[var(--color-border)]">Эхэлсэн хугацаа</th>
                                              <th className="text-center py-1.5 px-2.5 border-r border-[var(--color-border)]">Дууссан хугацаа</th>
                                              <th className="text-center py-1.5 px-2.5 border-r border-[var(--color-border)]">Зарцуулсан хугацаа</th>
                                              <th className="text-center py-1.5 px-2.5 border-r border-[var(--color-border)]">Эрчим хүч</th>
                                              <th className="text-center py-1.5 px-2.5 border-r border-[var(--color-border)]">Тариф</th>
                                              <th className="text-center py-1.5 px-2.5 font-semibold border-r border-[var(--color-border)]">Борлуулалт</th>
                                              <th className="text-center py-1.5 px-2.5 text-blue-500 border-r border-[var(--color-border)]">Шимтгэл</th>
                                              <th className="text-center py-1.5 px-2.5 font-bold text-emerald-600 dark:text-emerald-400 border-r border-[var(--color-border)]">Цэвэр орлого</th>
                                              <th className="text-center py-1.5 px-2.5 border-r border-[var(--color-border)]">Төлбөрийн хэлбэр</th>
                                              <th className="text-center py-1.5 px-2.5">Үлдэгдэл</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-[var(--color-border)]">
                                            {stationSessions.map((tx, sIdx) => (
                                              <tr key={tx.id} className="hover:bg-[var(--color-surface-2)]/40 transition-colors">
                                                <td className="py-1.5 px-2.5 text-center font-mono text-[11px] text-[var(--color-fg-subtle)] border-r border-[var(--color-border)]">
                                                  {sIdx + 1}
                                                </td>
                                                <td className="py-1.5 px-2.5 font-mono font-semibold text-emerald-500 border-r border-[var(--color-border)]">
                                                  <Link
                                                    href={`/transactions/${tx.id}`}
                                                    className="hover:underline"
                                                    title="Цэнэглэлтийн дэлгэрэнгүй хуудас руу очих"
                                                  >
                                                    #{tx.id}
                                                  </Link>
                                                </td>
                                                <td className="py-1.5 px-2.5 border-r border-[var(--color-border)]">
                                                  <span className="inline-flex items-center gap-1 rounded bg-[var(--color-surface-2)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--color-fg)]">
                                                    Буу {connectorLetter(tx.connectorId)}
                                                  </span>
                                                </td>
                                                <td className="py-1.5 px-2.5 text-[11px] text-[var(--color-fg-muted)] border-r border-[var(--color-border)]">
                                                  <DriverCell session={tx} />
                                                </td>
                                                <td className="py-1.5 px-2.5 text-[11px] text-[var(--color-fg-muted)] border-r border-[var(--color-border)] whitespace-nowrap">
                                                  {formatDateTime(tx.startTimestamp)}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-[11px] text-[var(--color-fg-muted)] border-r border-[var(--color-border)] whitespace-nowrap">
                                                  {formatDateTime(tx.stopTimestamp)}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-center text-[11px] font-medium text-[var(--color-fg)] border-r border-[var(--color-border)] whitespace-nowrap">
                                                  {durationText(tx.startTimestamp, tx.stopTimestamp)}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-right font-mono text-xs border-r border-[var(--color-border)]">
                                                  {formatNumber(tx.energyKwh, 2)} кВтц
                                                </td>
                                                <td className="py-1.5 px-2.5 text-right font-mono text-[11px] text-[var(--color-fg-subtle)] border-r border-[var(--color-border)]">
                                                  {tx.tariffPerKwh ? `${formatNumber(tx.tariffPerKwh)}₮` : '—'}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-right font-mono text-xs font-semibold text-[var(--color-fg)] border-r border-[var(--color-border)]">
                                                  {formatMoney(tx.cost)}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-right font-mono text-xs text-blue-500 border-r border-[var(--color-border)]">
                                                  {formatMoney(tx.feeAmount)}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-right font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 border-r border-[var(--color-border)]">
                                                  {formatMoney(tx.clientNet)}
                                                </td>
                                                <td className="py-1.5 px-2.5 border-r border-[var(--color-border)]">
                                                  <PaymentMethodBadge session={tx} />
                                                </td>
                                                <td className="py-1.5 px-2.5 text-right font-mono text-xs">
                                                  {balanceText(tx)}
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    )}
                                  </div>
                                </TD>
                              </TR>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </TBody>
                </Table>
              </TableWrap>
            </div>

            {/* Mobile Cards View matching Image 1 phone mockup */}
            <div className="block md:hidden p-3 space-y-3">
              {isLoading && !data ? (
                <div className="py-8 text-center text-xs text-[var(--color-fg-muted)]">Ачаалж байна...</div>
              ) : stations.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--color-fg-muted)]">
                  Сонгосон хугацаанд цэнэглэлтийн өгөгдөл олдсонгүй.
                </div>
              ) : (
                stations.map((s, idx) => {
                  const isExpanded = !!expandedStationIds[s.chargePointId];
                  const stationSessions = s.sessions ?? [];

                  return (
                    <div
                      key={s.chargePointId}
                      className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5 shadow-sm space-y-3"
                    >
                      {/* Top Header: Index, Station Name */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-2)] text-xs font-mono font-bold text-[var(--color-fg)]">
                            {idx + 1}
                          </span>
                          <div className="font-semibold text-xs sm:text-sm text-[var(--color-fg)] truncate">
                            {s.name}
                          </div>
                        </div>
                      </div>

                      {/* 3-column stats */}
                      <div className="grid grid-cols-3 gap-2 border-y border-[var(--color-border)] py-2 text-center">
                        <div>
                          <div className="text-[10px] text-[var(--color-fg-subtle)] uppercase">Цэнэглэлт</div>
                          <div className="font-bold text-xs text-[var(--color-fg)] font-mono">
                            {formatNumber(s.sessionsCount)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[var(--color-fg-subtle)] uppercase">Эрчим хүч</div>
                          <div className="font-bold text-xs text-[var(--color-fg)] font-mono">
                            {formatNumber(s.energyKwh, 1)} кВтц
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[var(--color-fg-subtle)] uppercase">Тариф</div>
                          <div className="font-bold text-xs text-[var(--color-fg)] font-mono">
                            {s.tariffPerKwh ? `${formatNumber(s.tariffPerKwh)}₮` : 'Хуваарьт'}
                          </div>
                        </div>
                      </div>

                      {/* Amount Breakdown Box */}
                      <div className="rounded-lg bg-[var(--color-bg)]/80 p-2.5 space-y-1.5 text-xs">
                        <div className="flex justify-between items-center text-[var(--color-fg-muted)]">
                          <span>Нийт борлуулалт:</span>
                          <span className="font-mono font-semibold text-[var(--color-fg)]">
                            {formatMoney(s.gross)}
                          </span>
                        </div>
                        <div className="flex justify-between items-center text-blue-500">
                          <span>Eplug шимтгэл ({s.feePercent}%):</span>
                          <span className="font-mono font-semibold">
                            -{formatMoney(s.feeAmount)}
                          </span>
                        </div>
                        <div className="flex justify-between items-center pt-1.5 border-t border-[var(--color-border)] text-emerald-600 dark:text-emerald-400 font-bold">
                          <span>Цэвэр орлого:</span>
                          <span className="font-mono text-sm">
                            {formatMoney(s.clientNet)}
                          </span>
                        </div>
                      </div>

                      {/* Toggle Drilldown Button */}
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => toggleStationExpand(s.chargePointId)}
                        className="w-full text-xs h-8 flex items-center justify-center gap-1.5"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronDown className="h-3.5 w-3.5 text-emerald-500" />
                            Цэнэглэлтүүдийг нуух ({stationSessions.length})
                          </>
                        ) : (
                          <>
                            <ChevronRight className="h-3.5 w-3.5" />
                            Цэнэглэлтүүдийг харах ({stationSessions.length})
                          </>
                        )}
                      </Button>

                      {/* Mobile Expanded Session Cards */}
                      {isExpanded && (
                        <div className="pt-2 space-y-2 border-t border-[var(--color-border)]">
                          {stationSessions.length === 0 ? (
                            <div className="py-3 text-center text-xs text-[var(--color-fg-subtle)]">
                              Энэ хугацаанд цэнэглэлт байхгүй.
                            </div>
                          ) : (
                            stationSessions.map((tx, sIdx) => (
                              <div
                                key={tx.id}
                                className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/40 p-2.5 text-xs space-y-1.5"
                              >
                                <div className="flex items-center justify-between">
                                  <Link
                                    href={`/transactions/${tx.id}`}
                                    className="font-mono font-bold text-emerald-500 hover:underline"
                                  >
                                    #{tx.id}
                                  </Link>
                                  <span className="rounded bg-[var(--color-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--color-fg-muted)]">
                                    Буу {connectorLetter(tx.connectorId)}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--color-fg-subtle)]">
                                  <span>{formatDateTime(tx.startTimestamp)}</span>
                                  <PaymentMethodBadge session={tx} />
                                </div>
                                <DriverCell session={tx} />
                                {tx.balanceAfter != null && (
                                  <div className="flex justify-between text-[11px] text-[var(--color-fg-muted)]">
                                    <span>Үлдэгдэл:</span>
                                    <span className="font-mono">{balanceText(tx)}</span>
                                  </div>
                                )}
                                <div className="flex justify-between items-center text-[11px]">
                                  <span>{formatNumber(tx.energyKwh, 2)} кВтц</span>
                                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                    {formatMoney(tx.clientNet)}
                                  </span>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* TAB 2: Өдрийн хөдөлгөөн Table */}
        {activeTab === 'daily' && (
          <TableWrap>
            <Table>
              <THead>
                <tr>
                  <TH className="w-10 text-center">№</TH>
                  <TH className="text-left">Огноо</TH>
                  <TH className="text-right">Цэнэглэлтийн тоо</TH>
                  <TH className="text-right">Эрчим хүч (кВтц)</TH>
                  <TH className="text-right">Борлуулалт (₮)</TH>
                  <TH className="text-right">Шимтгэл (₮)</TH>
                  <TH className="text-right">Цэвэр орлого (₮)</TH>
                </tr>
              </THead>
              <TBody>
                {isLoading && !data ? (
                  <TableLoading colSpan={7} />
                ) : daily.length === 0 ? (
                  <TableEmpty colSpan={7}>Өдрийн хөдөлгөөний өгөгдөл олдсонгүй.</TableEmpty>
                ) : (
                  daily.map((d, idx) => (
                    <TR key={d.date}>
                      <TD align="center" className="w-10 text-center font-mono text-xs text-[var(--color-fg-subtle)]">
                        {idx + 1}
                      </TD>
                      <TD align="left" className="font-mono font-medium text-xs">{formatDate(d.date)}</TD>
                      <TD className="text-right font-medium text-xs">{formatNumber(d.sessionsCount)}</TD>
                      <TD className="text-right font-mono text-xs">{formatNumber(d.energyKwh, 2)} кВтц</TD>
                      <TD className="text-right font-mono text-xs font-semibold text-[var(--color-fg)]">{formatMoney(d.gross)}</TD>
                      <TD className="text-right font-mono text-xs text-blue-500">{formatMoney(d.fee)}</TD>
                      <TD className="text-right font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        {formatMoney(d.net)}
                      </TD>
                    </TR>
                  ))
                )}
              </TBody>
            </Table>
          </TableWrap>
        )}

        {/* TAB 3: Холбогч бүрээр Table */}
        {activeTab === 'connectors' && (
          <TableWrap>
            <Table>
              <THead>
                <tr>
                  <TH className="w-10 text-center">№</TH>
                  <TH className="text-left">Станц</TH>
                  <TH className="text-center">Холбогч</TH>
                  <TH className="text-right">Цэнэглэлт</TH>
                  <TH className="text-right">Эрчим хүч (кВтц)</TH>
                  <TH className="text-right">Борлуулалт (₮)</TH>
                  <TH className="text-right">Шимтгэл (₮)</TH>
                  <TH className="text-right">Цэвэр орлого (₮)</TH>
                </tr>
              </THead>
              <TBody>
                {isLoading && !data ? (
                  <TableLoading colSpan={8} />
                ) : connectors.length === 0 ? (
                  <TableEmpty colSpan={8}>Холбогчийн өгөгдөл олдсонгүй.</TableEmpty>
                ) : (
                  connectors.map((c, idx) => (
                    <TR key={`${c.chargePointId}-${c.connectorId}`}>
                      <TD align="center" className="w-10 text-center font-mono text-xs text-[var(--color-fg-subtle)]">
                        {idx + 1}
                      </TD>
                      <TD align="left" className="font-medium text-xs">{c.stationName}</TD>
                      <TD>
                        <Badge tone="idle" className="text-[10px] py-0 px-1.5">Буу {connectorLetter(c.connectorId)}</Badge>
                      </TD>
                      <TD className="text-right font-medium text-xs">{formatNumber(c.sessionsCount)}</TD>
                      <TD className="text-right font-mono text-xs">{formatNumber(c.energyKwh, 2)} кВтц</TD>
                      <TD className="text-right font-mono text-xs font-semibold text-[var(--color-fg)]">{formatMoney(c.gross)}</TD>
                      <TD className="text-right font-mono text-xs text-blue-500">{formatMoney(c.fee)}</TD>
                      <TD className="text-right font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        {formatMoney(c.net)}
                      </TD>
                    </TR>
                  ))
                )}
              </TBody>
            </Table>
          </TableWrap>
        )}

        {/* TAB 4: Цэнэглэлтийн лог Table */}
        {activeTab === 'sessions' && (
          <TableWrap>
            <Table>
              <THead>
                <tr>
                  <TH className="w-10 text-center">№</TH>
                  <TH className="w-28 text-center whitespace-nowrap">Цэнэглэлтийн дугаар</TH>
                  <TH>Станц / Холбогч</TH>
                  <TH>Утас</TH>
                  <TH>Хугацаа</TH>
                  <TH className="text-right">Хэрэглээ</TH>
                  <TH className="text-right">Тариф</TH>
                  <TH className="text-right font-semibold">Борлуулалт</TH>
                  <TH className="text-right text-blue-500">Шимтгэл</TH>
                  <TH className="text-right font-bold text-emerald-600 dark:text-emerald-400">Цэвэр орлого</TH>
                  <TH>Төлбөрийн хэлбэр</TH>
                  <TH className="text-right">Үлдэгдэл</TH>
                </tr>
              </THead>
              <TBody>
                {isLoading && !data ? (
                  <TableLoading colSpan={12} />
                ) : sessions.length === 0 ? (
                  <TableEmpty colSpan={12}>Цэнэглэлтийн лог олдсонгүй.</TableEmpty>
                ) : (
                  sessions.map((tx, idx) => (
                    <TR key={tx.id}>
                      <TD align="center" className="w-10 text-center font-mono text-xs text-[var(--color-fg-subtle)]">
                        {idx + 1}
                      </TD>
                      <TD className="font-mono text-xs font-bold text-emerald-500 text-center">
                        <Link href={`/transactions/${tx.id}`} className="hover:underline">
                          #{tx.id}
                        </Link>
                      </TD>
                      <TD align="left">
                        <div className="font-medium text-xs text-[var(--color-fg)]">{tx.stationName}</div>
                        <div className="flex flex-wrap items-center gap-1 text-[10px] text-[var(--color-fg-subtle)] font-mono mt-0.5">
                          <span>Буу {connectorLetter(tx.connectorId)}</span>
                          {tx.vehicleModel ? (
                            <>
                              <span>·</span>
                              <span>{tx.vehicleModel}</span>
                            </>
                          ) : null}
                        </div>
                      </TD>
                      <TD align="left">
                        <DriverCell session={tx} />
                      </TD>
                      <TD align="left" className="text-xs">
                        <div>{formatDateTime(tx.startTimestamp)}</div>
                        <div className="text-[10px] text-[var(--color-fg-subtle)]">
                          {formatDateTime(tx.stopTimestamp)}
                        </div>
                        <div className="text-[10px] font-medium text-[var(--color-fg-muted)]">
                          {durationText(tx.startTimestamp, tx.stopTimestamp)}
                        </div>
                      </TD>
                      <TD className="text-right font-mono text-xs">{formatNumber(tx.energyKwh, 2)} кВтц</TD>
                      <TD className="text-right text-xs font-mono text-[var(--color-fg-muted)]">
                        {tx.tariffPerKwh ? `${formatMoney(tx.tariffPerKwh)}/кВтц` : '—'}
                      </TD>
                      <TD className="text-right font-mono text-xs font-semibold text-[var(--color-fg)]">
                        {formatMoney(tx.cost)}
                      </TD>
                      <TD className="text-right font-mono text-xs text-blue-500">
                        {formatMoney(tx.feeAmount)}
                        <span className="text-[10px] text-[var(--color-fg-subtle)] ml-1">
                          ({tx.feePercent}%)
                        </span>
                      </TD>
                      <TD className="text-right font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        {formatMoney(tx.clientNet)}
                      </TD>
                      <TD align="left">
                        <PaymentMethodBadge session={tx} />
                      </TD>
                      <TD className="text-right font-mono text-xs">{balanceText(tx)}</TD>
                    </TR>
                  ))
                )}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </Card>

      <Modal
        open={revenueFormOpen}
        onClose={() => setRevenueFormOpen(false)}
        size="2xl"
        title="Тайлан татах"
        description={`${range.from} — ${range.to}`}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setRevenueFormOpen(false)}>
              Болих
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={saveOnlyToDb}
              disabled={savingPreset || revenueReportLoading || reportStationIds.length === 0 || !!meterError || !!recipientError}
            >
              {savingPreset ? 'Хадгалж байна…' : 'Хадгалах'}
            </Button>
            <Button
              type="submit"
              form="revenue-report-form"
              disabled={revenueReportLoading || savingPreset || reportStationIds.length === 0 || !!meterError || !!recipientError}
              className="gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {revenueReportLoading ? 'Бэлдэж байна…' : 'Хадгалах & Excel'}
            </Button>
          </>
        }
      >
        <form id="revenue-report-form" onSubmit={submitRevenueForm} className="space-y-4 text-sm">
          {/* Clean Tab Bar */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--color-border)] pb-3">
            {(
              [
                { id: 'station', label: `1. Станц & Эзэмшигч (${reportStationIds.length})` },
                { id: 'meters', label: `2. Тоолуур (${meters.length}) & Зардал` },
                {
                  id: 'split',
                  label: `3. Орлого хуваарилалт (${round2(recipientTotalPct)}%)`,
                  error: !!recipientError,
                },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setModalTab(t.id)}
                className={cn(
                  'px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors',
                  modalTab === t.id
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-fg)]',
                  'error' in t && t.error && modalTab !== t.id ? 'text-rose-500' : '',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="max-h-[64vh] overflow-y-auto pr-1 space-y-4">
            {modalTab === 'station' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                <div className="space-y-4">
              {/* 0. Station Group & Multi-station selector */}
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/25 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--color-fg)]">
                    Станц / Бүлэг ({reportStationIds.length} сонгогдсон)
                  </span>
                  {stationGroups.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {stationGroups.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => selectGroupInModal(g)}
                          className={cn(
                            'px-2.5 py-1 rounded-full text-xs font-medium border transition-colors',
                            activeGroupId === g.id
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-[var(--color-surface-2)] text-[var(--color-fg)] border-[var(--color-border)] hover:border-emerald-500/60',
                          )}
                        >
                          {g.name} ({g.stationIds.length})
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                  {stationOptions.map((st) => {
                    const checked = reportStationIds.includes(st.id);
                    return (
                      <label
                        key={st.id}
                        className={cn(
                          'flex items-center gap-2 rounded-md border px-3 py-2 text-sm cursor-pointer transition-colors',
                          checked
                            ? 'border-emerald-500/60 bg-emerald-500/10 text-[var(--color-fg)] font-medium'
                            : 'border-[var(--color-border)] text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-2)]/40',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStationInModal(st.id)}
                          className="size-4 accent-emerald-600"
                        />
                        <span className="truncate">{st.name || st.cpId}</span>
                      </label>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Input
                    value={reportGroupName}
                    onChange={(e) => setReportGroupName(e.target.value)}
                    placeholder="Нэгдсэн тайлан / бүлгийн нэр (ж.нь: Зайсан хилл)"
                    className="h-9 flex-1 min-w-[12rem] text-sm"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={saveCurrentAsGroup}
                    disabled={reportStationIds.length === 0 || !reportGroupName.trim()}
                    className="h-9 text-xs"
                  >
                    {activeGroupId ? 'Бүлэг шинэчлэх' : 'Бүлэг хадгалах'}
                  </Button>
                  {activeGroupId && (
                    <button
                      type="button"
                      onClick={deleteActiveGroup}
                      aria-label="Бүлэг устгах"
                      className="grid size-9 place-items-center rounded-md text-[var(--color-fg-muted)] hover:bg-rose-500/10 hover:text-rose-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
                </div>

              {/* 1. Meter reading date/time & owners */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Тоолуурын заалтын огноо" htmlFor="meter-date">
                  <Input
                    id="meter-date"
                    type="date"
                    value={meterDateInput}
                    onChange={(e) => setMeterDateInput(e.target.value)}
                  />
                </Field>
                <Field label="Тоолуурын заалтын цаг, минут" htmlFor="meter-time">
                  <Input
                    id="meter-time"
                    type="time"
                    step="1"
                    value={meterTimeInput}
                    onChange={(e) => setMeterTimeInput(e.target.value)}
                  />
                </Field>
                <Field label="Станц эзэмшигч" htmlFor="station-owner">
                  <Input
                    id="station-owner"
                    value={stationOwnerInput}
                    onChange={(e) => setStationOwnerInput(e.target.value)}
                    placeholder="Станц эзэмшигч"
                  />
                </Field>
                <Field label="Талбай эзэмшигч" htmlFor="site-owner">
                  <Input
                    id="site-owner"
                    value={siteOwnerInput}
                    onChange={(e) => setSiteOwnerInput(e.target.value)}
                    placeholder="Талбай эзэмшигч"
                  />
                </Field>
              </div>
              </div>
            )}

            {modalTab === 'meters' && (
              <div className="space-y-4">

          {/* 2. Dynamic Meters (1, 2, 3...) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[var(--color-fg)]">
                Тоолуурууд ({meters.length})
              </span>
              <Button type="button" variant="secondary" size="sm" onClick={addMeter} className="h-8 gap-1 text-xs">
                <Plus className="h-3.5 w-3.5" />
                Тоолуур нэмэх
              </Button>
            </div>

            {meters.map((m, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/30 p-3.5 space-y-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    aria-label={`Тоолуур ${idx + 1} нэр`}
                    value={m.label}
                    onChange={(e) => updateMeter(idx, { label: e.target.value })}
                    className="h-9 w-36 text-sm font-medium"
                  />
                  <Select
                    aria-label={`Тоолуур ${idx + 1} төрөл`}
                    value={m.type}
                    onChange={(e) =>
                      updateMeter(idx, { type: e.target.value as 'single' | 'three_tier' })
                    }
                    className="h-9 text-sm"
                  >
                    <option value="single">1 тарифт (Энгийн)</option>
                    <option value="three_tier">3 тарифт (Өдөр / Оргил / Шөнө)</option>
                  </Select>
                  <div className="flex items-center gap-1.5 ml-auto">
                    <span className="text-xs text-[var(--color-fg-muted)]">Коэф:</span>
                    <Input
                      aria-label={`Тоолуур ${idx + 1} коэффициент`}
                      inputMode="decimal"
                      value={m.ctCoefficient}
                      onChange={(e) => updateMeter(idx, { ctCoefficient: e.target.value })}
                      className="h-9 w-16 text-sm text-center"
                    />
                    {meters.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeMeter(idx)}
                        aria-label="Тоолуур устгах"
                        className="grid size-8 place-items-center rounded-md text-[var(--color-fg-muted)] hover:bg-rose-500/10 hover:text-rose-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {m.type === 'single' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <Field label="Эхний заалт" hint="Өмнөх эцсийн заалт">
                      <Input
                        inputMode="decimal"
                        value={m.start}
                        onChange={(e) => updateMeter(idx, { start: e.target.value })}
                        placeholder="0.00"
                      />
                    </Field>
                    <Field label="Эцсийн заалт" error={meterErrors[idx]}>
                      <Input
                        inputMode="decimal"
                        value={m.end}
                        onChange={(e) => updateMeter(idx, { end: e.target.value })}
                        placeholder="0.00"
                        autoFocus={idx === 0}
                      />
                    </Field>
                    <Field label="Суурь үнэ (₮/кВтц)">
                      <Input
                        inputMode="decimal"
                        value={m.basePrice}
                        onChange={(e) => updateMeter(idx, { basePrice: e.target.value })}
                        placeholder="278"
                      />
                    </Field>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-3 gap-2 text-center text-[11px] font-medium text-[var(--color-fg-muted)]">
                      <span>Өдөр</span>
                      <span>Оргил</span>
                      <span>Шөнө</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <Input
                        inputMode="decimal"
                        value={m.dayPrice}
                        onChange={(e) => updateMeter(idx, { dayPrice: e.target.value })}
                        placeholder="Үнэ (278)"
                        className="h-7 text-xs text-center"
                      />
                      <Input
                        inputMode="decimal"
                        value={m.peakPrice}
                        onChange={(e) => updateMeter(idx, { peakPrice: e.target.value })}
                        placeholder="Үнэ (417)"
                        className="h-7 text-xs text-center"
                      />
                      <Input
                        inputMode="decimal"
                        value={m.nightPrice}
                        onChange={(e) => updateMeter(idx, { nightPrice: e.target.value })}
                        placeholder="Үнэ (168)"
                        className="h-7 text-xs text-center"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <Input
                        inputMode="decimal"
                        value={m.dayStart}
                        onChange={(e) => updateMeter(idx, { dayStart: e.target.value })}
                        placeholder="Өдөр эхний"
                        className="h-8 text-xs"
                      />
                      <Input
                        inputMode="decimal"
                        value={m.peakStart}
                        onChange={(e) => updateMeter(idx, { peakStart: e.target.value })}
                        placeholder="Оргил эхний"
                        className="h-8 text-xs"
                      />
                      <Input
                        inputMode="decimal"
                        value={m.nightStart}
                        onChange={(e) => updateMeter(idx, { nightStart: e.target.value })}
                        placeholder="Шөнө эхний"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <Input
                        inputMode="decimal"
                        value={m.dayEnd}
                        onChange={(e) => updateMeter(idx, { dayEnd: e.target.value })}
                        placeholder="Өдөр эцсийн"
                        className="h-8 text-xs"
                      />
                      <Input
                        inputMode="decimal"
                        value={m.peakEnd}
                        onChange={(e) => updateMeter(idx, { peakEnd: e.target.value })}
                        placeholder="Оргил эцсийн"
                        className="h-8 text-xs"
                      />
                      <Input
                        inputMode="decimal"
                        value={m.nightEnd}
                        onChange={(e) => updateMeter(idx, { nightEnd: e.target.value })}
                        placeholder="Шөнө эцсийн"
                        className="h-8 text-xs"
                      />
                    </div>
                    {meterErrors[idx] && (
                      <p className="text-xs text-rose-500">{meterErrors[idx]}</p>
                    )}
                  </div>
                )}

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => updateMeter(idx, { showAdvanced: !m.showAdvanced })}
                    className="text-[11px] font-medium text-[var(--color-fg-muted)] hover:text-[var(--color-fg)] underline"
                  >
                    {m.showAdvanced
                      ? 'Нэмэлт тохиргоо нуух'
                      : m.type === 'single'
                        ? `Тохиргоо: Cos φ ${m.cosPhiPercent}% · Чадал ${m.capacityChargeFormula} · СЭХ ${m.renewablePerKwh}`
                        : `Тохиргоо: Оргил коэф ${m.peakPowerCoeff} · Чадал ${m.peakCapacityPrice} · НӨАТ ${m.vatPercent}%`}
                  </button>
                  {m.showAdvanced && (
                    m.type === 'single' ? (
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        <Field label="Cos φ (%)">
                          <Input
                            inputMode="decimal"
                            value={m.cosPhiPercent}
                            onChange={(e) => updateMeter(idx, { cosPhiPercent: e.target.value })}
                            placeholder="15"
                            className="h-8 text-xs"
                          />
                        </Field>
                        <Field label="Чадал (томьёо/дүн)">
                          <Input
                            value={m.capacityChargeFormula}
                            onChange={(e) => updateMeter(idx, { capacityChargeFormula: e.target.value })}
                            placeholder="16275*1.1"
                            className="h-8 text-xs"
                          />
                        </Field>
                        <Field label="СЭХ (₮/кВтц)">
                          <Input
                            inputMode="decimal"
                            value={m.renewablePerKwh}
                            onChange={(e) => updateMeter(idx, { renewablePerKwh: e.target.value })}
                            placeholder="23.79"
                            className="h-8 text-xs"
                          />
                        </Field>
                      </div>
                    ) : (
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        <Field label="Оргил коэф">
                          <Input
                            inputMode="decimal"
                            value={m.peakPowerCoeff}
                            onChange={(e) => updateMeter(idx, { peakPowerCoeff: e.target.value })}
                            placeholder="150"
                            className="h-8 text-xs"
                          />
                        </Field>
                        <Field label="Чадлын тариф">
                          <Input
                            inputMode="decimal"
                            value={m.peakCapacityPrice}
                            onChange={(e) => updateMeter(idx, { peakCapacityPrice: e.target.value })}
                            placeholder="16275"
                            className="h-8 text-xs"
                          />
                        </Field>
                        <Field label="НӨАТ (%)">
                          <Input
                            inputMode="decimal"
                            value={m.vatPercent}
                            onChange={(e) => updateMeter(idx, { vatPercent: e.target.value })}
                            placeholder="10"
                            className="h-8 text-xs"
                          />
                        </Field>
                      </div>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* 3. Costs */}
          <Field label="Дата сим тогтмол зардал (₮)" htmlFor="sim-cost">
            <Input
              id="sim-cost"
              inputMode="numeric"
              value={simCostInput}
              onChange={(e) => setSimCostInput(e.target.value)}
              placeholder="5000"
            />
          </Field>
          {extraCosts.map((c, i) => (
            <div key={i} className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <label className="group inline-flex min-w-0 max-w-[80%] cursor-text items-center gap-1.5 rounded-md border border-dashed border-[var(--color-border)] bg-[var(--color-surface-2)]/40 px-2 py-1 hover:border-[var(--color-brand)] focus-within:border-solid focus-within:border-[var(--color-brand)]">
                  <Pencil className="h-3.5 w-3.5 shrink-0 text-[var(--color-fg-muted)] group-hover:text-[var(--color-brand)]" aria-hidden="true" />
                  <input
                    aria-label={`Зардал ${i + 1}-ийн нэр`}
                    title="Нэрийг өөрчлөх"
                    value={c.label}
                    onChange={(e) => updateExtraCost(i, { label: e.target.value })}
                    onFocus={(e) => e.currentTarget.select()}
                    placeholder="Зардлын нэр"
                    size={Math.max(4, (c.label || 'Зардлын нэр').length)}
                    className="min-w-0 bg-transparent text-sm font-medium text-[var(--color-fg)] placeholder:text-[var(--color-fg-subtle)] focus:outline-none"
                  />
                </label>
                <span className="shrink-0 text-sm font-medium text-[var(--color-fg)]">(₮)</span>
                <button
                  type="button"
                  onClick={() => removeExtraCost(i)}
                  aria-label="Устгах"
                  className="ml-auto grid size-7 shrink-0 place-items-center rounded-md text-[var(--color-fg-muted)] hover:bg-rose-500/10 hover:text-rose-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <Input
                aria-label={`${c.label || 'Бусад зардал'} дүн`}
                inputMode="numeric"
                value={c.amount}
                onChange={(e) => updateExtraCost(i, { amount: e.target.value })}
                placeholder="0"
                autoFocus={i === extraCosts.length - 1 && !c.amount}
              />
              <Input
                aria-label={`${c.label || 'Бусад зардал'} тайлбар`}
                value={c.note ?? ''}
                onChange={(e) => updateExtraCost(i, { note: e.target.value })}
                placeholder="Тайлбар (заавал биш) — Excel-ийн «Тайлбар» баганад орно"
                className="h-8 text-xs"
              />
            </div>
          ))}
          <Button type="button" variant="secondary" size="sm" onClick={addExtraCost} className="w-full gap-1 border-dashed h-9">
            <Plus className="h-3.5 w-3.5" />
            Бусад зардал нэмэх
          </Button>

          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/40 px-4 py-3 text-sm text-[var(--color-fg-muted)]">
            Нийт тоолуурын хэрэглээ:{' '}
            <span className="font-mono font-semibold text-[var(--color-fg)]">
              {totalPreviewKwh > 0 && !meterError
                ? `${formatNumber(totalPreviewKwh, 2)} кВтц`
                : '—'}
            </span>
            <span className="ml-3 text-xs">Хоосон үлдээвэл Excel дээр гараар оруулж болно.</span>
          </div>
              </div>
            )}

          {modalTab === 'split' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--color-fg)]">
                  Хүлээн авагчид (Нийт: {round2(recipientTotalPct)}%)
                </span>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="secondary" size="sm" onClick={addRecipient} className="h-8 gap-1 text-xs">
                    <Plus className="h-3.5 w-3.5" />
                    Хүлээн авагч нэмэх
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setAccountsDirOpen((v) => !v)}
                    className="h-8 text-xs"
                  >
                    {accountsDirOpen ? 'Дансны сан хаах' : `Дансны сан (${savedAccounts.length})`}
                  </Button>
                </div>
              </div>
              {recipientError && <p className="text-sm text-rose-500">{recipientError}</p>}
              <div className="space-y-2.5">
                {recipients.map((rc, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2.5 items-center rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/20 p-3">
                    <div className="col-span-12 sm:col-span-4">
                      <Input
                        value={rc.name}
                        onChange={(e) => updateRecipient(idx, { name: e.target.value })}
                        placeholder="Хүлээн авагчийн нэр"
                        className="h-9 text-sm"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <Input
                        value={rc.bank}
                        onChange={(e) => updateRecipient(idx, { bank: e.target.value })}
                        placeholder="Банк"
                        className="h-9 text-sm"
                      />
                    </div>
                    <div className="col-span-5 sm:col-span-3">
                      <Input
                        value={rc.account}
                        onChange={(e) => updateRecipient(idx, { account: e.target.value })}
                        placeholder="Дансны дугаар"
                        className="h-9 text-sm font-mono"
                      />
                    </div>
                    <div className="col-span-3 sm:col-span-1">
                      <Input
                        inputMode="decimal"
                        value={rc.percent}
                        onChange={(e) => updateRecipient(idx, { percent: e.target.value })}
                        placeholder="%"
                        className="h-9 text-sm text-center"
                      />
                    </div>
                    <div className="col-span-12 sm:col-span-2 flex items-center justify-end gap-1.5">
                      <Select
                        aria-label="Хадгалсан данснаас сонгох"
                        value=""
                        onChange={(e) => {
                          const acc = savedAccounts.find((a) => a.id === e.target.value);
                          if (acc) {
                            updateRecipient(idx, {
                              name: acc.name,
                              bank: acc.bank,
                              account: acc.account,
                            });
                          }
                        }}
                        className="h-9 text-xs flex-1"
                      >
                        <option value="">Данс…</option>
                        {savedAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name}
                          </option>
                        ))}
                      </Select>
                      <button
                        type="button"
                        onClick={() => saveRecipientToDirectory(rc)}
                        title="Дансны санд хадгалах"
                        className="px-2 h-9 rounded-md border border-[var(--color-border)] text-xs font-medium text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400"
                      >
                        +
                      </button>
                      {recipients.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRecipient(idx)}
                          aria-label="Устгах"
                          className="grid size-9 place-items-center rounded-md text-[var(--color-fg-muted)] hover:text-rose-500"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {accountsDirOpen && (
                <div className="rounded-lg border border-dashed border-[var(--color-border)] p-3.5 space-y-2.5 bg-[var(--color-surface-2)]/30">
                  <div className="text-xs font-semibold text-[var(--color-fg-muted)]">
                    Хадгалсан дансууд (Манай IT / Эзэмшигч / Гуравдагч тал)
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {savedAccounts.map((acc) => (
                      <div key={acc.id} className="flex items-center justify-between gap-2 text-sm py-1">
                        <span className="truncate">
                          <span className="font-medium">{acc.name}</span> · {acc.bank} · <span className="font-mono">{acc.account}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => removeSavedAccount(acc.id)}
                          aria-label="Данс устгах"
                          className="text-[var(--color-fg-muted)] hover:text-rose-500"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-12 gap-2 pt-2 border-t border-[var(--color-border)]/60">
                    <Input
                      value={newAccName}
                      onChange={(e) => setNewAccName(e.target.value)}
                      placeholder="Нэр (ж.нь: СЕКУОИА...)"
                      className="col-span-5 h-9 text-sm"
                    />
                    <Input
                      value={newAccBank}
                      onChange={(e) => setNewAccBank(e.target.value)}
                      placeholder="Банк"
                      className="col-span-2 h-9 text-sm"
                    />
                    <Input
                      value={newAccNum}
                      onChange={(e) => setNewAccNum(e.target.value)}
                      placeholder="Дансны дугаар"
                      className="col-span-4 h-9 text-sm"
                    />
                    <Button type="button" variant="secondary" size="sm" onClick={addSavedAccount} className="col-span-1 h-9 text-sm">
                      +
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
          </div>
        </form>
      </Modal>
    </div>
  );
}

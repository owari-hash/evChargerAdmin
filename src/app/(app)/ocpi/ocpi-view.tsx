'use client';

import * as React from 'react';
import useSWR from 'swr';
import { toast } from 'sonner';
import {
  Activity,
  BatteryCharging,
  CheckCircle2,
  Copy,
  Globe,
  KeyRound,
  Link2,
  Pencil,
  Play,
  Plus,
  Receipt,
  RefreshCw,
  RotateCw,
  Square,
  Trash2,
  Unlink,
  Zap,
} from 'lucide-react';
import { api, apiUrl, fetcher } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { Badge, Button, Card, CardBody, CardHeader, Input } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/modal';
import { StatCard, StatGrid } from '@/components/stat-card';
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

type TabKey = 'locations' | 'tariffs' | 'sessions' | 'cdrs' | 'commands' | 'cpo-partners';

interface OcpiCpoPartnerItem {
  id: string;
  code: string;
  name: string;
  cpoCountryCode: string;
  cpoPartyId: string;
  emspCountryCode: string;
  emspPartyId: string;
  versionsUrl: string;
  status: 'DISCONNECTED' | 'PENDING' | 'CONNECTED';
  allowedChargePointIds: string[];
  lastHandshakeAt?: string;
  stats: {
    sessions: number;
    active: number;
    energyKwh: number;
    revenue: number;
  };
}

interface OcpiStatusResponse {
  enabled: boolean;
  publicVersionsUrl: string;
  connection: {
    code: string;
    name: string;
    cpoCountryCode: string;
    cpoPartyId: string;
    emspCountryCode: string;
    emspPartyId: string;
    versionsUrl: string;
    status: 'DISCONNECTED' | 'PENDING' | 'CONNECTED';
    lastHandshakeAt?: string;
    lastLocationSyncAt?: string;
    lastTariffSyncAt?: string;
    lastSessionSyncAt?: string;
    lastCdrSyncAt?: string;
    lastError?: string;
  };
  counts: {
    locations: number;
    tariffs: number;
    activeSessions: number;
    sessions: number;
    cdrs: number;
    commands: number;
  };
  totals: {
    energyKwh: number;
    revenueInclVat: number;
  };
}

interface OcpiLocationItem {
  id: string;
  locationId: string;
  name?: string;
  customName?: string;
  mappedCpId?: string;
  evseLabels?: Record<string, string>;
  address?: string;
  city?: string;
  evses?: Array<{
    uid: string;
    evse_id?: string;
    status?: string;
    connectors?: Array<{
      id: string;
      standard?: string;
      power_type?: string;
      max_electric_power?: number;
      tariff_ids?: string[];
    }>;
  }>;
  lastUpdated?: string;
}

interface OcpiTariffItem {
  id: string;
  tariffId: string;
  currency: string;
  type: string;
  elements?: Array<{
    price_components?: Array<{ type: string; price: number; vat?: number; step_size?: number }>;
    restrictions?: { start_time?: string; end_time?: string };
  }>;
  lastUpdated?: string;
}

interface OcpiSessionItem {
  id: string;
  sessionId: string;
  locationId?: string;
  evseUid?: string;
  kwh: number;
  authMethod?: string;
  authorizationReference?: string;
  totalCost?: { excl_vat?: number; incl_vat?: number };
  status: string;
  startDateTime?: string;
  lastUpdated?: string;
}

interface OcpiCdrItem {
  id: string;
  cdrId: string;
  sessionId?: string;
  totalEnergy: number;
  totalTime: number;
  totalCost?: { excl_vat?: number; incl_vat?: number };
  chargingPeriods?: unknown[];
  startDateTime?: string;
  endDateTime?: string;
}

interface OcpiCommandItem {
  id: string;
  commandId: string;
  commandType: 'START_SESSION' | 'STOP_SESSION';
  locationId?: string;
  evseUid?: string;
  sessionId?: string;
  status: string;
  immediateResult?: string;
  asyncResult?: string;
  message?: string;
  createdAt?: string;
}

export function OcpiView({ canAdmin = false }: { canAdmin?: boolean }) {
  const [tab, setTab] = React.useState<TabKey>('locations');
  const [handshakeOpen, setHandshakeOpen] = React.useState(false);
  const [tokenA, setTokenA] = React.useState('');
  const [versionsUrl, setVersionsUrl] = React.useState('');
  const [busy, setBusy] = React.useState<string | null>(null);

  const [startTarget, setStartTarget] = React.useState<{ locationId: string; evseUid: string } | null>(null);
  const [startTokenUid, setStartTokenUid] = React.useState('TEST-ADMIN-01');
  const [stopModalOpen, setStopModalOpen] = React.useState(false);
  const [manualStopSessionId, setManualStopSessionId] = React.useState('');
  const [editTarget, setEditTarget] = React.useState<OcpiLocationItem | null>(null);
  const [editCustomName, setEditCustomName] = React.useState('');
  const [editMappedCpId, setEditMappedCpId] = React.useState('');
  const [editEvseLabels, setEditEvseLabels] = React.useState<Record<string, string>>({});

  // Outgoing CPO partner management state
  const [cpoModalOpen, setCpoModalOpen] = React.useState(false);
  const [editingPartner, setEditingPartner] = React.useState<OcpiCpoPartnerItem | null>(null);
  const [cpoName, setCpoName] = React.useState('');
  const [cpoCode, setCpoCode] = React.useState('');
  const [cpoEmspCountry, setCpoEmspCountry] = React.useState('MN');
  const [cpoEmspParty, setCpoEmspParty] = React.useState('');
  const [cpoAllowedIds, setCpoAllowedIds] = React.useState<string[]>([]);
  const [issuedTokenInfo, setIssuedTokenInfo] = React.useState<{
    name: string;
    tokenA: string;
    versionsUrl: string;
    partyId: string;
  } | null>(null);

  const { data: statusData, mutate: mutateStatus } = useSWR<OcpiStatusResponse>(
    apiUrl('ocpi/status'),
    fetcher,
    { refreshInterval: 15_000 },
  );

  const { data: locData, mutate: mutateLocs } = useSWR<{ items: OcpiLocationItem[] }>(
    tab === 'locations' ? apiUrl('ocpi/locations') : null,
    fetcher,
  );
  const { data: tariffData, mutate: mutateTariffs } = useSWR<{ items: OcpiTariffItem[] }>(
    tab === 'tariffs' ? apiUrl('ocpi/tariffs') : null,
    fetcher,
  );
  const { data: sessionData, mutate: mutateSessions } = useSWR<{ items: OcpiSessionItem[] }>(
    tab === 'sessions' ? apiUrl('ocpi/sessions') : null,
    fetcher,
    { refreshInterval: 10_000 },
  );
  const { data: cdrData, mutate: mutateCdrs } = useSWR<{ items: OcpiCdrItem[] }>(
    tab === 'cdrs' ? apiUrl('ocpi/cdrs') : null,
    fetcher,
  );
  const { data: cmdData, mutate: mutateCmds } = useSWR<{ items: OcpiCommandItem[] }>(
    tab === 'commands' ? apiUrl('ocpi/commands') : null,
    fetcher,
    { refreshInterval: 5_000 },
  );
  const { data: cpoPartnersData, mutate: mutateCpoPartners } = useSWR<{
    publicVersionsUrl: string;
    cpoCountryCode: string;
    cpoPartyId: string;
    partners: OcpiCpoPartnerItem[];
  }>(tab === 'cpo-partners' ? apiUrl('ocpi/cpo/partners') : null, fetcher);
  const { data: nativeStationsData } = useSWR<{
    data: Array<{ id: string; cpId: string; name?: string }>;
  }>(cpoModalOpen ? apiUrl('charge-points', { limit: 100 }) : null, fetcher);

  const conn = statusData?.connection;
  const connected = conn?.status === 'CONNECTED';

  async function runAction(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Алдаа гарлаа');
    } finally {
      setBusy(null);
    }
  }

  async function handleHandshake(e: React.FormEvent) {
    e.preventDefault();
    if (!tokenA.trim()) return;
    await runAction('handshake', async () => {
      await api.post('ocpi/handshake', {
        tokenA: tokenA.trim(),
        ...(versionsUrl.trim() ? { versionsUrl: versionsUrl.trim() } : {}),
      });
      toast.success('OCPI холболт амжилттай үүслээ');
      setHandshakeOpen(false);
      setTokenA('');
      await mutateStatus();
    });
  }

  async function handleSync(kind: 'locations' | 'tariffs' | 'sessions' | 'cdrs') {
    await runAction(`sync-${kind}`, async () => {
      const res = await api.post<{ count: number }>(`ocpi/sync/${kind}`, {});
      toast.success(`${kind}: ${res.count} бичлэг шинэчлэгдлээ`);
      await mutateStatus();
      if (kind === 'locations') await mutateLocs();
      if (kind === 'tariffs') await mutateTariffs();
      if (kind === 'sessions') await mutateSessions();
      if (kind === 'cdrs') await mutateCdrs();
    });
  }

  async function handleStartSession(e: React.FormEvent) {
    e.preventDefault();
    if (!startTarget) return;
    await runAction('start', async () => {
      await api.post('ocpi/commands/start', {
        locationId: startTarget.locationId,
        evseUid: startTarget.evseUid,
        tokenUid: startTokenUid.trim() || 'TEST-ADMIN-01',
      });
      toast.success('START_SESSION команд илгээгдлээ');
      setStartTarget(null);
      setTab('commands');
      await mutateCmds();
    });
  }

  async function handleStopSession(sessionId: string) {
    await runAction(`stop-${sessionId}`, async () => {
      await api.post('ocpi/commands/stop', { sessionId });
      toast.success('STOP_SESSION команд илгээгдлээ');
      await mutateCmds();
      await mutateSessions();
    });
  }

  async function handleSaveCustomName(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    await runAction(`rename-${editTarget.locationId}`, async () => {
      await api.patch(`ocpi/locations/${encodeURIComponent(editTarget.locationId)}`, {
        customName: editCustomName.trim() || null,
        mappedCpId: editMappedCpId.trim() || null,
        evseLabels: editEvseLabels,
      });
      toast.success('Станцын нэр хадгалагдлаа');
      setEditTarget(null);
      await mutateLocs();
    });
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-[var(--color-brand)]" />
              OCPI 2.2.1 Роаминг — charger.mn
            </span>
          }
          description={
            statusData
              ? `eMSP (${conn?.emspCountryCode}/${conn?.emspPartyId}) ↔ CPO (${conn?.cpoCountryCode}/${conn?.cpoPartyId}) · ${statusData.publicVersionsUrl}`
              : 'Ачааллаж байна...'
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {statusData && (
                <Badge tone={statusData.enabled ? 'ok' : 'warn'}>
                  {statusData.enabled ? 'OCPI_ENABLED=true' : 'OCPI_ENABLED=false'}
                </Badge>
              )}
              <Badge tone={connected ? 'ok' : 'idle'}>
                {conn?.status ?? 'DISCONNECTED'}
              </Badge>
              {canAdmin && (
                <>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      setVersionsUrl(conn?.versionsUrl ?? '');
                      setHandshakeOpen(true);
                    }}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Token A холбох
                  </Button>
                  {connected && (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy !== null}
                        onClick={() =>
                          runAction('rotate', async () => {
                            await api.post('ocpi/rotate-token', {});
                            toast.success('Token B / Token C шинэчлэгдлээ');
                            await mutateStatus();
                          })
                        }
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        Token шинэчлэх
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busy !== null}
                        onClick={() =>
                          runAction('disconnect', async () => {
                            await api.post('ocpi/disconnect', {});
                            toast.success('Холболт салгагдлаа');
                            await mutateStatus();
                          })
                        }
                      >
                        <Unlink className="h-3.5 w-3.5" />
                        Салгах
                      </Button>
                    </>
                  )}
                </>
              )}
            </div>
          }
        />
        {conn?.lastError && (
          <CardBody className="border-t border-[var(--color-border)] bg-red-500/5 py-2.5 text-xs text-red-500">
            Сүүлийн алдаа: {conn.lastError}
          </CardBody>
        )}
      </Card>

      <StatGrid>
        <StatCard label="Станц (Locations)" value={statusData?.counts.locations ?? 0} icon={Zap} />
        <StatCard
          label="Идэвхтэй сесс"
          value={statusData?.counts.activeSessions ?? 0}
          icon={BatteryCharging}
        />
        <StatCard
          label="Нийт CDR / Эрчим хүч"
          value={`${statusData?.counts.cdrs ?? 0} / ${statusData?.totals.energyKwh ?? 0} кВт·ц`}
          icon={Receipt}
        />
        <StatCard
          label="Нийт дүн (НӨАТ-тай)"
          value={`${(statusData?.totals.revenueInclVat ?? 0).toLocaleString()} ₮`}
          icon={Activity}
        />
      </StatGrid>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] px-4 py-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['locations', 'Станцууд'],
                ['tariffs', 'Тариф'],
                ['sessions', 'Сессүүд'],
                ['cdrs', 'CDR тооцоо'],
                ['commands', 'Командын лог'],
                ['cpo-partners', 'Түншүүдэд олгох (CPO)'],
              ] as Array<[TabKey, string]>
            ).map(([k, label]) => (
              <Button
                key={k}
                size="sm"
                variant={tab === k ? 'primary' : 'ghost'}
                onClick={() => setTab(k)}
              >
                {label}
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            {tab === 'cpo-partners' && canAdmin && (
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  setEditingPartner(null);
                  setCpoName('');
                  setCpoCode('');
                  setCpoEmspCountry('MN');
                  setCpoEmspParty('');
                  setCpoAllowedIds([]);
                  setCpoModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                CPO түнш нэмэх
              </Button>
            )}
            {tab === 'sessions' && (
              <Button
                size="sm"
                variant="danger"
                disabled={!connected || busy !== null}
                onClick={() => setStopModalOpen(true)}
              >
                <Square className="h-3.5 w-3.5" />
                STOP_SESSION
              </Button>
            )}
            {tab !== 'commands' && tab !== 'cpo-partners' && (
              <Button
                size="sm"
                variant="secondary"
                disabled={!connected || busy !== null}
                onClick={() => handleSync(tab)}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy === `sync-${tab}` ? 'animate-spin' : ''}`} />
                Синк хийх
              </Button>
            )}
          </div>
        </div>

        <TableWrap>
          {tab === 'locations' && (
            <Table>
              <THead>
                <TR>
                  <TH>ID</TH>
                  <TH>Нэр / Хаяг</TH>
                  <TH>Хошуунууд (EVSE)</TH>
                  <TH>Үйлдэл</TH>
                </TR>
              </THead>
              <TBody>
                {!locData ? (
                  <TableLoading colSpan={4} />
                ) : locData.items.length === 0 ? (
                  <TableEmpty colSpan={4}>Станц олдсонгүй. Эхлээд Token A-гаар холбогдоод Синк хийнэ үү.</TableEmpty>
                ) : (
                  locData.items.map((loc) => {
                    const evses = loc.evses ?? [];
                    return (
                      <TR key={loc.locationId}>
                        <TD className="font-mono text-xs align-top">
                          <div>{loc.locationId}</div>
                          {loc.mappedCpId && (
                            <div className="mt-1">
                              <Badge tone="brand">QR: {loc.mappedCpId}</Badge>
                            </div>
                          )}
                        </TD>
                        <TD className="align-top">
                          <div className="font-medium">{loc.customName?.trim() || loc.name || loc.locationId}</div>
                          {loc.customName?.trim() && loc.name && loc.customName.trim() !== loc.name && (
                            <div className="text-[11px] text-[var(--color-fg-muted)]">
                              Гуравдагч тал: {loc.name}
                            </div>
                          )}
                          <div className="text-xs text-[var(--color-fg-muted)]">{loc.address}</div>
                        </TD>
                        <TD className="align-top">
                          {evses.length === 0 ? (
                            <span className="text-xs text-[var(--color-fg-muted)]">—</span>
                          ) : (
                            <div className="space-y-1.5">
                              {evses.map((evse, idx) => {
                                const conn0 = evse.connectors?.[0];
                                const kw = conn0?.max_electric_power
                                  ? `${(conn0.max_electric_power / 1000).toFixed(0)} кВт`
                                  : '—';
                                const customLabel = loc.evseLabels?.[evse.uid]?.trim();
                                const displayLabel = customLabel || evse.evse_id || evse.uid;
                                return (
                                  <div
                                    key={evse.uid}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/40 px-2.5 py-1.5 text-xs"
                                  >
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-semibold text-[var(--color-fg)]">
                                        #{idx + 1} {displayLabel}
                                      </span>
                                      {customLabel && evse.evse_id && customLabel !== evse.evse_id && (
                                        <span className="font-mono text-[11px] text-[var(--color-fg-muted)]">
                                          ({evse.evse_id})
                                        </span>
                                      )}
                                      <Badge
                                        tone={
                                          evse.status === 'AVAILABLE'
                                            ? 'ok'
                                            : evse.status === 'CHARGING' || evse.status === 'PREPARING'
                                              ? 'info'
                                              : 'warn'
                                        }
                                      >
                                        {evse.status ?? 'UNKNOWN'}
                                      </Badge>
                                      <span className="text-[11px] text-[var(--color-fg-muted)]">
                                        {kw} · {conn0?.standard ?? '—'}
                                      </span>
                                    </div>
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      disabled={!connected || (evse.status !== 'AVAILABLE' && evse.status !== 'PREPARING')}
                                      onClick={() => setStartTarget({ locationId: loc.locationId, evseUid: evse.uid })}
                                    >
                                      <Play className="h-3 w-3" /> Эхлүүлэх
                                    </Button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </TD>
                        <TD className="align-top">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditTarget(loc);
                              setEditCustomName(loc.customName ?? loc.name ?? '');
                              setEditMappedCpId(loc.mappedCpId ?? '');
                              setEditEvseLabels(loc.evseLabels ?? {});
                            }}
                          >
                            <Pencil className="h-3 w-3" /> Засах
                          </Button>
                        </TD>
                      </TR>
                    );
                  })
                )}
              </TBody>
            </Table>
          )}

          {tab === 'tariffs' && (
            <Table>
              <THead>
                <TR>
                  <TH>Тариф ID</TH>
                  <TH>Төрөл / Валют</TH>
                  <TH>Цагийн муж ба Үнэ (НӨАТ-гүй → НӨАТ-тай)</TH>
                  <TH>Шинэчилсэн</TH>
                </TR>
              </THead>
              <TBody>
                {!tariffData ? (
                  <TableLoading colSpan={4} />
                ) : tariffData.items.length === 0 ? (
                  <TableEmpty colSpan={4}>Тариф олдсонгүй.</TableEmpty>
                ) : (
                  tariffData.items.map((t) => (
                    <TR key={t.tariffId}>
                      <TD className="font-mono text-xs">{t.tariffId}</TD>
                      <TD>{t.type} · {t.currency}</TD>
                      <TD className="space-y-1 text-xs">
                        {(t.elements ?? []).map((el, i) => {
                          const pc = el.price_components?.[0];
                          const incl = pc ? Math.round(pc.price * (1 + (pc.vat ?? 0) / 100)) : 0;
                          return (
                            <div key={i}>
                              {el.restrictions?.start_time ?? '00:00'}–{el.restrictions?.end_time ?? '24:00'}:{' '}
                              <span className="font-mono">{pc?.price ?? 0} ₮</span> →{' '}
                              <span className="font-semibold">{incl} ₮/кВт·ц</span>
                            </div>
                          );
                        })}
                      </TD>
                      <TD className="text-xs">{t.lastUpdated ? formatDateTime(t.lastUpdated) : '—'}</TD>
                    </TR>
                  ))
                )}
              </TBody>
            </Table>
          )}

          {tab === 'sessions' && (
            <Table>
              <THead>
                <TR>
                  <TH>Session ID</TH>
                  <TH>Байршил / EVSE</TH>
                  <TH>Эрчим хүч</TH>
                  <TH>Нийт дүн</TH>
                  <TH>Төлөв</TH>
                  <TH>Үйлдэл</TH>
                </TR>
              </THead>
              <TBody>
                {!sessionData ? (
                  <TableLoading colSpan={6} />
                ) : sessionData.items.length === 0 ? (
                  <TableEmpty colSpan={6}>Сесс олдсонгүй.</TableEmpty>
                ) : (
                  sessionData.items.map((s) => (
                    <TR key={s.sessionId}>
                      <TD className="font-mono text-xs">{s.sessionId}</TD>
                      <TD className="text-xs">{s.evseUid ?? s.locationId ?? '—'}</TD>
                      <TD className="font-mono text-xs">{s.kwh.toFixed(2)} кВт·ц</TD>
                      <TD className="text-xs">{Math.round(s.totalCost?.incl_vat ?? 0).toLocaleString()} ₮</TD>
                      <TD>
                        <Badge tone={s.status === 'ACTIVE' ? 'info' : s.status === 'COMPLETED' ? 'ok' : 'warn'}>
                          {s.status}
                        </Badge>
                      </TD>
                      <TD>
                        {s.status === 'ACTIVE' && (
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busy !== null}
                            onClick={() => handleStopSession(s.sessionId)}
                          >
                            <Square className="h-3 w-3" /> Зогсоох
                          </Button>
                        )}
                      </TD>
                    </TR>
                  ))
                )}
              </TBody>
            </Table>
          )}

          {tab === 'cdrs' && (
            <Table>
              <THead>
                <TR>
                  <TH>CDR ID</TH>
                  <TH>Эхэлсэн</TH>
                  <TH>Эрчим хүч</TH>
                  <TH>Хугацаа (цаг)</TH>
                  <TH>НӨАТ-тай дүн</TH>
                </TR>
              </THead>
              <TBody>
                {!cdrData ? (
                  <TableLoading colSpan={5} />
                ) : cdrData.items.length === 0 ? (
                  <TableEmpty colSpan={5}>CDR олдсонгүй.</TableEmpty>
                ) : (
                  cdrData.items.map((c) => (
                    <TR key={c.cdrId}>
                      <TD className="font-mono text-xs">{c.cdrId}</TD>
                      <TD className="text-xs">{c.startDateTime ? formatDateTime(c.startDateTime) : '—'}</TD>
                      <TD className="font-mono text-xs">{c.totalEnergy.toFixed(2)} кВт·ц</TD>
                      <TD className="font-mono text-xs">{c.totalTime.toFixed(2)}</TD>
                      <TD className="font-semibold text-xs">
                        {Math.round(c.totalCost?.incl_vat ?? 0).toLocaleString()} ₮
                      </TD>
                    </TR>
                  ))
                )}
              </TBody>
            </Table>
          )}

          {tab === 'commands' && (
            <Table>
              <THead>
                <TR>
                  <TH>Төрөл</TH>
                  <TH>Байршил / Сесс</TH>
                  <TH>Шууд хариу</TH>
                  <TH>Эцсийн үр дүн</TH>
                  <TH>Огноо</TH>
                </TR>
              </THead>
              <TBody>
                {!cmdData ? (
                  <TableLoading colSpan={5} />
                ) : cmdData.items.length === 0 ? (
                  <TableEmpty colSpan={5}>Командын түүх алга.</TableEmpty>
                ) : (
                  cmdData.items.map((c) => (
                    <TR key={c.commandId}>
                      <TD className="font-mono text-xs">{c.commandType}</TD>
                      <TD className="text-xs">{c.evseUid ?? c.locationId ?? c.sessionId ?? '—'}</TD>
                      <TD className="text-xs">{c.immediateResult ?? '—'}</TD>
                      <TD>
                        <Badge tone={c.status === 'ACCEPTED' ? 'ok' : c.status === 'PENDING' ? 'info' : 'danger'}>
                          {c.asyncResult ?? c.status}
                        </Badge>
                      </TD>
                      <TD className="text-xs">{c.createdAt ? formatDateTime(c.createdAt) : '—'}</TD>
                    </TR>
                  ))
                )}
              </TBody>
            </Table>
          )}

          {tab === 'cpo-partners' && (
            <div className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)] px-4 py-3 text-xs">
                <div className="space-y-0.5">
                  <div className="font-semibold text-[var(--color-fg)]">
                    Eplug OCPI 2.2.1 CPO (Станцуудаа бусад платформд нээх)
                  </div>
                  <div className="text-[var(--color-fg-muted)]">
                    Versions URL:{' '}
                    <span className="font-mono text-[var(--color-fg)]">
                      {cpoPartnersData?.publicVersionsUrl ?? statusData?.publicVersionsUrl ?? '—'}
                    </span>{' '}
                    · CPO Party:{' '}
                    <span className="font-mono text-[var(--color-fg)]">
                      {cpoPartnersData?.cpoCountryCode ?? 'MN'} / {cpoPartnersData?.cpoPartyId ?? 'EPL'}
                    </span>
                  </div>
                </div>
              </div>

              <Table>
                <THead>
                  <TR>
                    <TH>Түнш / Код</TH>
                    <TH>eMSP Party</TH>
                    <TH>Төлөв</TH>
                    <TH>Станцууд</TH>
                    <TH>Сесс / кВт·ц / Дүн</TH>
                    <TH>Сүүлийн холболт</TH>
                    <TH>Үйлдэл</TH>
                  </TR>
                </THead>
                <TBody>
                  {!cpoPartnersData ? (
                    <TableLoading colSpan={7} />
                  ) : cpoPartnersData.partners.length === 0 ? (
                    <TableEmpty colSpan={7}>
                      Одоогоор CPO түнш бүртгэгдээгүй байна. «CPO түнш нэмэх» товчоор Token A үүсгэнэ үү.
                    </TableEmpty>
                  ) : (
                    cpoPartnersData.partners.map((p) => (
                      <TR key={p.id}>
                        <TD>
                          <div className="font-medium">{p.name}</div>
                          <div className="font-mono text-[11px] text-[var(--color-fg-muted)]">{p.code}</div>
                        </TD>
                        <TD className="font-mono text-xs">
                          {p.emspCountryCode} / {p.emspPartyId}
                        </TD>
                        <TD>
                          <Badge
                            tone={
                              p.status === 'CONNECTED'
                                ? 'ok'
                                : p.status === 'PENDING'
                                  ? 'info'
                                  : 'danger'
                            }
                          >
                            {p.status === 'CONNECTED'
                              ? 'Холбогдсон'
                              : p.status === 'PENDING'
                                ? 'Token A хүлээгдэж байна'
                                : 'Салгагдсан'}
                          </Badge>
                        </TD>
                        <TD className="text-xs">
                          {p.allowedChargePointIds.length === 0
                            ? 'Бүх станц'
                            : `${p.allowedChargePointIds.length} станц`}
                        </TD>
                        <TD className="font-mono text-xs">
                          <div>{p.stats.sessions} сесс ({p.stats.active} идэвхтэй)</div>
                          <div className="text-[var(--color-fg-muted)]">
                            {p.stats.energyKwh} кВт·ц · {p.stats.revenue.toLocaleString()} ₮
                          </div>
                        </TD>
                        <TD className="text-xs">
                          {p.lastHandshakeAt ? formatDateTime(p.lastHandshakeAt) : '—'}
                        </TD>
                        <TD>
                          {canAdmin && (
                            <div className="flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setEditingPartner(p);
                                  setCpoName(p.name);
                                  setCpoCode(p.code);
                                  setCpoEmspCountry(p.emspCountryCode);
                                  setCpoEmspParty(p.emspPartyId);
                                  setCpoAllowedIds(p.allowedChargePointIds);
                                  setCpoModalOpen(true);
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                title="Шинэ Token A үүсгэх"
                                disabled={busy !== null}
                                onClick={() =>
                                  void runAction(`regen-${p.id}`, async () => {
                                    const res = await api.patch<{ tokenA?: string }>(
                                      `ocpi/cpo/partners/${p.id}`,
                                      { regenerateTokenA: true },
                                    );
                                    if (res.tokenA) {
                                      setIssuedTokenInfo({
                                        name: p.name,
                                        tokenA: res.tokenA,
                                        versionsUrl:
                                          cpoPartnersData.publicVersionsUrl ??
                                          statusData?.publicVersionsUrl ??
                                          '',
                                        partyId: `${p.emspCountryCode}/${p.emspPartyId}`,
                                      });
                                    }
                                    await mutateCpoPartners();
                                  })
                                }
                              >
                                <KeyRound className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy !== null}
                                onClick={() =>
                                  void runAction(`del-${p.id}`, async () => {
                                    await api.del(`ocpi/cpo/partners/${p.id}`);
                                    toast.success('Түнш устгагдлаа');
                                    await mutateCpoPartners();
                                  })
                                }
                              >
                                <Trash2 className="h-3.5 w-3.5 text-[var(--color-danger)]" />
                              </Button>
                            </div>
                          )}
                        </TD>
                      </TR>
                    ))
                  )}
                </TBody>
              </Table>
            </div>
          )}
        </TableWrap>
      </Card>

      <Modal open={handshakeOpen} onClose={() => setHandshakeOpen(false)} title="charger.mn — Token A холболт">
        <form onSubmit={handleHandshake} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Token A (нэг удаагийн)</label>
            <Input
              required
              value={tokenA}
              onChange={(e) => setTokenA(e.target.value)}
              placeholder="charger.mn-ээс өгсөн Token A"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">CPO Versions URL (заавал биш)</label>
            <Input
              value={versionsUrl}
              onChange={(e) => setVersionsUrl(e.target.value)}
              placeholder="https://ev.charger.mn/ocpi/versions"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setHandshakeOpen(false)}>
              Болих
            </Button>
            <Button type="submit" variant="primary" disabled={busy === 'handshake'}>
              <CheckCircle2 className="h-4 w-4" /> Холбох
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!startTarget} onClose={() => setStartTarget(null)} title="Туршилтын цэнэглэлт эхлүүлэх">
        <form onSubmit={handleStartSession} className="space-y-4">
          <div className="text-xs text-[var(--color-fg-muted)]">
            Байршил: <span className="font-mono">{startTarget?.locationId}</span> · Хошуу:{' '}
            <span className="font-mono">{startTarget?.evseUid}</span>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Хэрэглэгчийн Token UID</label>
            <Input
              required
              value={startTokenUid}
              onChange={(e) => setStartTokenUid(e.target.value)}
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setStartTarget(null)}>
              Болих
            </Button>
            <Button type="submit" variant="primary" disabled={busy === 'start'}>
              <Play className="h-4 w-4" /> START_SESSION илгээх
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={stopModalOpen} onClose={() => setStopModalOpen(false)} title="STOP_SESSION илгээх">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const sid = manualStopSessionId.trim();
            if (!sid) return;
            await handleStopSession(sid);
            setManualStopSessionId('');
            setStopModalOpen(false);
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Session ID</label>
            <Input
              required
              value={manualStopSessionId}
              onChange={(e) => setManualStopSessionId(e.target.value)}
              placeholder="Жишээ нь: 4471"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setStopModalOpen(false)}>
              Болих
            </Button>
            <Button type="submit" variant="danger" disabled={busy !== null}>
              <Square className="h-4 w-4" /> STOP_SESSION илгээх
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!editTarget} onClose={() => setEditTarget(null)} title="Станцын нэр засах">
        <form onSubmit={handleSaveCustomName} className="space-y-4">
          <div className="text-xs text-[var(--color-fg-muted)] space-y-1">
            <div>
              Location ID: <span className="font-mono">{editTarget?.locationId}</span>
            </div>
            {editTarget?.name && (
              <div>
                Гуравдагч талын нэр: <span className="font-medium text-[var(--color-fg)]">{editTarget.name}</span>
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Манай системд харагдах нэр</label>
            <Input
              value={editCustomName}
              onChange={(e) => setEditCustomName(e.target.value)}
              placeholder={editTarget?.name || 'Станцын нэр оруулах'}
              maxLength={120}
            />
            <p className="text-[11px] text-[var(--color-fg-muted)]">
              Хоосон үлдээж хадгалбал гуравдагч талын анхны нэрээр харагдана. OCPI синк хийхэд энэ нэр устахгүй.
            </p>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Хуучин Eplug Station ID (QR шилжүүлэх — заавал биш)</label>
            <Input
              value={editMappedCpId}
              onChange={(e) => setEditMappedCpId(e.target.value)}
              placeholder="Жишээ нь: CP001 эсвэл EPLUG-01"
              maxLength={120}
            />
            <p className="text-[11px] text-[var(--color-fg-muted)]">
              Хэрэв энэ станц дээр хуучин Eplug-ийн QR наалт байгаа бол хуучин cpId-г нь энд бичнэ үү — QR уншуулахад автоматаар энэ OCPI станц руу орно.
            </p>
          </div>
          {(editTarget?.evses ?? []).length > 0 && (
            <div className="space-y-2">
              <label className="text-xs font-medium">Хошуунуудын нэр (хэрэглэгчид харагдах)</label>
              <div className="space-y-2">
                {(editTarget?.evses ?? []).map((evse, idx) => (
                  <div key={evse.uid} className="space-y-1">
                    <div className="text-[11px] text-[var(--color-fg-muted)] font-mono">
                      #{idx + 1} · {evse.evse_id ?? evse.uid}
                    </div>
                    <Input
                      value={editEvseLabels[evse.uid] ?? ''}
                      onChange={(e) =>
                        setEditEvseLabels((prev) => ({
                          ...prev,
                          [evse.uid]: e.target.value,
                        }))
                      }
                      placeholder={evse.evse_id ?? evse.uid}
                      maxLength={80}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setEditTarget(null)}>
              Болих
            </Button>
            <Button type="submit" variant="primary" disabled={busy === `rename-${editTarget?.locationId}`}>
              Хадгалах
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={cpoModalOpen}
        onClose={() => setCpoModalOpen(false)}
        title={editingPartner ? 'OCPI CPO түнш засах' : 'Шинэ OCPI CPO түнш бүртгэх'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runAction('save-cpo-partner', async () => {
              if (editingPartner) {
                await api.patch(`ocpi/cpo/partners/${editingPartner.id}`, {
                  name: cpoName.trim(),
                  allowedChargePointIds: cpoAllowedIds,
                });
                toast.success('Түншийн мэдээлэл шинэчлэгдлээ');
              } else {
                const res = await api.post<{ tokenA: string; publicVersionsUrl: string }>(
                  'ocpi/cpo/partners',
                  {
                    name: cpoName.trim(),
                    code: cpoCode.trim().toLowerCase(),
                    emspCountryCode: cpoEmspCountry.trim().toUpperCase() || 'MN',
                    emspPartyId: cpoEmspParty.trim().toUpperCase(),
                    allowedChargePointIds: cpoAllowedIds,
                  },
                );
                setIssuedTokenInfo({
                  name: cpoName.trim(),
                  tokenA: res.tokenA,
                  versionsUrl: res.publicVersionsUrl,
                  partyId: `${cpoEmspCountry.trim().toUpperCase() || 'MN'}/${cpoEmspParty.trim().toUpperCase()}`,
                });
                toast.success('CPO түнш үүслээ. Token A-г түнш рүү илгээнэ үү.');
              }
              setCpoModalOpen(false);
              await mutateCpoPartners();
            });
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Түншийн нэр</label>
            <Input
              required
              value={cpoName}
              onChange={(e) => setCpoName(e.target.value)}
              placeholder="Жишээ нь: charger.mn"
            />
          </div>
          {!editingPartner && (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Дотоод код (a-z, 0-9, _)</label>
                <Input
                  required
                  value={cpoCode}
                  onChange={(e) => setCpoCode(e.target.value)}
                  placeholder="Жишээ нь: charger_mn_emsp"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">eMSP Country Code</label>
                  <Input
                    required
                    maxLength={2}
                    value={cpoEmspCountry}
                    onChange={(e) => setCpoEmspCountry(e.target.value.toUpperCase())}
                    placeholder="MN"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">eMSP Party ID (3 үсэг)</label>
                  <Input
                    required
                    maxLength={3}
                    value={cpoEmspParty}
                    onChange={(e) => setCpoEmspParty(e.target.value.toUpperCase())}
                    placeholder="CHR"
                  />
                </div>
              </div>
            </>
          )}
          <div className="space-y-1.5">
            <label className="text-xs font-medium">
              Зөвшөөрөх станцууд (хоосон орхивол бүх станцыг олгоно)
            </label>
            <div className="max-h-48 overflow-y-auto rounded-lg border border-[var(--color-border)] p-2 space-y-1">
              {(nativeStationsData?.data ?? []).map((cp) => {
                const checked = cpoAllowedIds.includes(cp.id);
                return (
                  <label
                    key={cp.id}
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-[var(--color-surface-2)]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setCpoAllowedIds((prev) =>
                          checked ? prev.filter((x) => x !== cp.id) : [...prev, cp.id],
                        )
                      }
                    />
                    <span className="font-medium">{cp.name || cp.cpId}</span>
                    <span className="font-mono text-[10px] text-[var(--color-fg-muted)]">{cp.cpId}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCpoModalOpen(false)}>
              Болих
            </Button>
            <Button type="submit" variant="primary" disabled={busy === 'save-cpo-partner'}>
              {editingPartner ? 'Хадгалах' : 'Үүсгэх ба Token A авах'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!issuedTokenInfo}
        onClose={() => setIssuedTokenInfo(null)}
        title={`OCPI Token A — ${issuedTokenInfo?.name ?? ''}`}
        confirmClose={false}
      >
        <div className="space-y-3 text-xs">
          <p className="text-[var(--color-fg-muted)]">
            Энэ нэг удаагийн Token A-г зөвхөн одоо харуулна. Түнш талдаа доорх мэдээллийг дамжуулна уу:
          </p>
          <div className="space-y-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3 font-mono">
            <div>
              <span className="text-[var(--color-fg-muted)]">Versions URL: </span>
              <span>{issuedTokenInfo?.versionsUrl}</span>
            </div>
            <div>
              <span className="text-[var(--color-fg-muted)]">CPO Party: </span>
              <span>MN / EPL</span>
            </div>
            <div>
              <span className="text-[var(--color-fg-muted)]">eMSP Party: </span>
              <span>{issuedTokenInfo?.partyId}</span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="break-all font-bold text-[var(--color-brand)]">
                Token A: {issuedTokenInfo?.tokenA}
              </span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  if (issuedTokenInfo?.tokenA) {
                    void navigator.clipboard.writeText(issuedTokenInfo.tokenA);
                    toast.success('Token A хуулагдлаа');
                  }
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                Хуулах
              </Button>
            </div>
          </div>
          <div className="flex justify-end">
            <Button variant="primary" onClick={() => setIssuedTokenInfo(null)}>
              Ойлголоо
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

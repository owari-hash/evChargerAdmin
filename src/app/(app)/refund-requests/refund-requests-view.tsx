'use client';

import * as React from 'react';
import useSWR, { mutate as globalMutate } from 'swr';
import Link from 'next/link';
import { Check, Clock, RotateCcw, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, apiUrl, errorMessage, fetcher } from '@/lib/client';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { Badge, Button, Card, Input, Select } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/modal';
import { Pagination } from '@/components/ui/pagination';
import { StatCard, StatGrid } from '@/components/stat-card';
import { Table, TableEmpty, TableLoading, TableWrap, TBody, TD, TH, THead, TR } from '@/components/ui/table';

type RefundStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

interface RefundRequestRow {
  id: string;
  userId: string;
  userName: string | null;
  phone: string | null;
  amount: number;
  bankName: string;
  accountNumber: string;
  accountName: string;
  reason: string | null;
  walletBalanceAtRequest: number;
  status: RefundStatus;
  adminNote: string | null;
  handledBy: string | null;
  handledAt: string | null;
  createdAt: string;
}

interface RefundRequestsResponse {
  data: RefundRequestRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary?: {
    pendingCount: number;
    approvedCount: number;
    approvedAmount: number;
  };
}

const STATUS_META: Record<RefundStatus, { label: string; tone: 'warn' | 'ok' | 'danger' }> = {
  PENDING: { label: 'Хүлээгдэж буй', tone: 'warn' },
  APPROVED: { label: 'Зөвшөөрсөн', tone: 'ok' },
  REJECTED: { label: 'Татгалзсан', tone: 'danger' },
};

export function RefundRequestsView({ canEdit }: { canEdit: boolean }) {
  const [search, setSearch] = React.useState('');
  const [debounced, setDebounced] = React.useState('');
  const [status, setStatus] = React.useState<'all' | RefundStatus>('all');
  const [page, setPage] = React.useState(1);
  const [limit, setLimit] = React.useState(50);

  const [actionTarget, setActionTarget] = React.useState<{
    row: RefundRequestRow;
    nextStatus: 'APPROVED' | 'REJECTED';
  } | null>(null);
  const [adminNote, setAdminNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const key = apiUrl('refund-requests', { search: debounced || undefined, status, page, limit });
  const { data, isLoading, mutate } = useSWR<RefundRequestsResponse>(key, fetcher, {
    keepPreviousData: true,
  });

  const rows = data?.data ?? [];
  const total = data?.total ?? 0;
  const summary = data?.summary;

  async function submitDecision() {
    if (!actionTarget) return;
    setBusy(true);
    try {
      await api.patch(`refund-requests/${encodeURIComponent(actionTarget.row.id)}`, {
        status: actionTarget.nextStatus,
        adminNote: adminNote.trim() || undefined,
      });
      toast.success(
        actionTarget.nextStatus === 'APPROVED'
          ? 'Буцаалтын хүсэлтийг зөвшөөрлөө'
          : 'Буцаалтын хүсэлтээс татгалзлаа',
      );
      setActionTarget(null);
      setAdminNote('');
      await Promise.all([
        mutate(),
        globalMutate(apiUrl('refund-requests', { status: 'PENDING', limit: 1 })),
      ]);
      void mutate();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <StatGrid>
        <StatCard
          label="Нийт хүсэлт"
          value={formatNumber(total)}
          sub="Бүртгэгдсэн буцаалтын хүсэлтүүд"
          icon={RotateCcw}
          tone="brand"
        />
        <StatCard
          label="Хүлээгдэж буй"
          value={formatNumber(summary?.pendingCount ?? 0)}
          sub="Шийдвэрлэлт хүлээж буй хүсэлт"
          icon={Clock}
          tone="info"
        />
        <StatCard
          label="Зөвшөөрсөн дүн"
          value={formatMoney(summary?.approvedAmount ?? 0)}
          sub={`${formatNumber(summary?.approvedCount ?? 0)} хүсэлт зөвшөөрөгдсөн`}
          icon={Check}
          tone="ok"
        />
      </StatGrid>

      <Card className="p-3 sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-fg-subtle)]" />
              <Input
                type="search"
                placeholder="Жолооч, утас, банк, данс, шалтгаанаар хайх..."
                className="pl-9 h-9 text-xs"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <Select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as 'all' | RefundStatus);
                setPage(1);
              }}
              options={[
                { value: 'all', label: 'Төлөв: Бүгд' },
                { value: 'PENDING', label: 'Хүлээгдэж буй' },
                { value: 'APPROVED', label: 'Зөвшөөрсөн' },
                { value: 'REJECTED', label: 'Татгалзсан' },
              ]}
              className="w-44 text-xs"
            />
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <TableWrap>
          <Table>
            <THead>
              <TR>
                <TH className="w-10 text-center">№</TH>
                <TH>Огноо</TH>
                <TH>Жолооч</TH>
                <TH>Утас</TH>
                <TH align="right" className="text-right">
                  Хүссэн дүн
                </TH>
                <TH>Банк / Данс</TH>
                <TH>Шалтгаан</TH>
                <TH className="text-center">Төлөв</TH>
                {canEdit ? <TH className="text-center">Үйлдэл</TH> : null}
              </TR>
            </THead>
            <TBody>
              {isLoading && rows.length === 0 ? (
                <TableLoading colSpan={canEdit ? 9 : 8} rows={6} />
              ) : rows.length === 0 ? (
                <TableEmpty colSpan={canEdit ? 9 : 8}>Буцаалтын хүсэлт олдсонгүй</TableEmpty>
              ) : (
                rows.map((r, index) => {
                  const meta = STATUS_META[r.status];
                  return (
                    <TR key={r.id}>
                      <TD className="text-center text-xs text-[var(--color-fg-muted)]">
                        {(page - 1) * limit + index + 1}
                      </TD>
                      <TD className="whitespace-nowrap text-xs">{formatDateTime(r.createdAt)}</TD>
                      <TD className="text-xs font-medium">
                        {r.userId ? (
                          <Link
                            href={`/drivers/${encodeURIComponent(r.userId)}`}
                            className="text-[var(--color-brand)] hover:underline"
                          >
                            {r.userName || 'Нэргүй жолооч'}
                          </Link>
                        ) : (
                          r.userName || '—'
                        )}
                      </TD>
                      <TD className="whitespace-nowrap text-xs font-mono">{r.phone || '—'}</TD>
                      <TD align="right" className="whitespace-nowrap text-right text-xs font-mono font-semibold">
                        {formatMoney(r.amount)}
                      </TD>
                      <TD className="text-xs">
                        <div className="font-medium">{r.bankName}</div>
                        <div className="text-[var(--color-fg-muted)] font-mono">
                          {r.accountNumber} · {r.accountName}
                        </div>
                      </TD>
                      <TD className="max-w-xs text-xs text-[var(--color-fg-muted)]">
                        <div>{r.reason || '—'}</div>
                        {r.adminNote ? (
                          <div className="mt-0.5 text-[11px] text-[var(--color-fg)]">
                            Админ: {r.adminNote}
                          </div>
                        ) : null}
                      </TD>
                      <TD className="text-center">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </TD>
                      {canEdit ? (
                        <TD className="text-center">
                          <div className="inline-flex items-center gap-1">
                            {r.status !== 'APPROVED' ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                className="h-7 px-2 text-xs gap-1"
                                onClick={() => {
                                  setAdminNote(r.adminNote ?? '');
                                  setActionTarget({ row: r, nextStatus: 'APPROVED' });
                                }}
                              >
                                <Check className="h-3.5 w-3.5" />
                                Зөвшөөрөх
                              </Button>
                            ) : null}
                            {r.status !== 'REJECTED' ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs gap-1 text-[var(--color-danger,#dc2626)]"
                                onClick={() => {
                                  setAdminNote(r.adminNote ?? '');
                                  setActionTarget({ row: r, nextStatus: 'REJECTED' });
                                }}
                              >
                                <X className="h-3.5 w-3.5" />
                                Татгалзах
                              </Button>
                            ) : null}
                          </div>
                        </TD>
                      ) : null}
                    </TR>
                  );
                })
              )}
            </TBody>
          </Table>
        </TableWrap>

        <Pagination
          page={page}
          limit={limit}
          total={total}
          onPageChange={setPage}
          onLimitChange={(l: number) => {
            setLimit(l);
            setPage(1);
          }}
        />
      </Card>

      <Modal
        open={Boolean(actionTarget)}
        onClose={() => setActionTarget(null)}
        title={
          actionTarget?.nextStatus === 'APPROVED'
            ? 'Буцаалтын хүсэлт зөвшөөрөх'
            : 'Буцаалтын хүсэлтээс татгалзах'
        }
        description={
          actionTarget
            ? `${actionTarget.row.userName || actionTarget.row.phone || 'Жолооч'} — ${formatMoney(actionTarget.row.amount)} (${actionTarget.row.bankName} ${actionTarget.row.accountNumber})`
            : ''
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setActionTarget(null)} disabled={busy}>
              Болих
            </Button>
            <Button
              variant={actionTarget?.nextStatus === 'APPROVED' ? 'primary' : 'danger'}
              size="sm"
              onClick={submitDecision}
              disabled={busy}
            >
              {busy ? 'Хадгалж байна…' : 'Батлах'}
            </Button>
          </div>
        }
      >
        <label className="block space-y-1 text-xs">
          <span className="text-[var(--color-fg-muted)]">Тэмдэглэл (заавал биш)</span>
          <Input
            value={adminNote}
            onChange={(e) => setAdminNote(e.target.value)}
            placeholder="Шилжүүлгийн дугаар эсвэл тайлбар..."
          />
        </label>
      </Modal>
    </div>
  );
}

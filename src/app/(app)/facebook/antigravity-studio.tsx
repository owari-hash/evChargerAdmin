'use client';

import * as React from 'react';
import useSWR from 'swr';
import { toast } from 'sonner';
import {
  Bot,
  Download,
  Film,
  Image as ImageIcon,
  Link2,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { api, apiUrl, fetcher } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input } from '@/components/ui/primitives';

interface AntigravityStatusResponse {
  config: {
    agyBinaryPath: string;
    figmaFileKey: string;
    figmaMcpUrl: string;
    autoConnectMcp: boolean;
    requireApproval: boolean;
    mcpConnected: boolean;
    lastStatusNote?: string;
  };
  hasFigmaToken: boolean;
  agyInstalled: boolean;
  agyVersion: string;
  mcpConfigured: boolean;
}

interface AntigravityMessageItem {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  status: 'PENDING' | 'AWAITING_APPROVAL' | 'DONE' | 'ERROR';
  deniedActions?: string[];
  assetIds?: string[];
  createdAt: string;
}

interface FigmaLibraryAssetItem {
  id: string;
  title: string;
  figmaFileKey?: string;
  figmaNodeId?: string;
  figmaUrl?: string;
  filename: string;
  imageUrl: string;
  source: 'FIGMA_EXPORT' | 'UPLOAD' | 'AGY_GENERATED';
  createdAt: string;
}

interface ReelFileItem {
  file: string;
  sizeMB: number;
  updatedAt?: string;
}

interface ReelStatusResponse {
  online: boolean;
  port: number;
  mcpConfigured: boolean;
  compositions: string[];
  renderedFiles: ReelFileItem[];
}

function resolveLibraryMediaUrl(url: string): string {
  const match = url.match(/\/antigravity\/media\/([^/?#]+)/);
  if (match?.[1]) {
    return apiUrl(`antigravity/media/${match[1]}`);
  }
  return url;
}

const QUICK_COMMANDS = [
  'Figma дээр шинэ станцын постер үүсгээд хадгал',
  'Хамтран ажиллах постерыг шинэчилж хадгал',
  'Сүүлийн станцуудын мэдээллээр пост бэлд',
];

export function AntigravityStudio({
  onPostCreated,
}: {
  onPostCreated?: () => Promise<void> | void;
}) {
  const { data: statusData, mutate: mutateStatus } = useSWR<AntigravityStatusResponse>(
    apiUrl('antigravity/status'),
    fetcher,
  );
  const { data: msgData, mutate: mutateMessages } = useSWR<{ items: AntigravityMessageItem[] }>(
    apiUrl('antigravity/messages'),
    fetcher,
  );
  const { data: libData, mutate: mutateLibrary } = useSWR<{ items: FigmaLibraryAssetItem[] }>(
    apiUrl('antigravity/library'),
    fetcher,
  );
  const { data: reelData, mutate: mutateReel } = useSWR<ReelStatusResponse>(
    apiUrl('antigravity/reel/status'),
    fetcher,
  );

  const [selectedReelComp, setSelectedReelComp] = React.useState('EplugReel');
  const [activeReelFile, setActiveReelFile] = React.useState<string | null>(null);

  const [figmaFileKey, setFigmaFileKey] = React.useState('');
  const [figmaMcpUrl, setFigmaMcpUrl] = React.useState('https://mcp.figma.com/mcp');
  const [figmaToken, setFigmaToken] = React.useState('');
  const [autoConnectMcp, setAutoConnectMcp] = React.useState(true);
  const [requireApproval, setRequireApproval] = React.useState(true);
  const [prompt, setPrompt] = React.useState('');
  const [busy, setBusy] = React.useState<string | null>(null);

  // Selected asset for "Create Facebook Post"
  const [selectedAssetId, setSelectedAssetId] = React.useState<string | null>(null);
  const [fbCaption, setFbCaption] = React.useState('');

  React.useEffect(() => {
    const c = statusData?.config;
    if (!c) return;
    setFigmaFileKey(c.figmaFileKey || '');
    setFigmaMcpUrl(c.figmaMcpUrl || 'https://mcp.figma.com/mcp');
    setAutoConnectMcp(Boolean(c.autoConnectMcp));
    setRequireApproval(c.requireApproval !== false);
  }, [statusData]);

  const messages = React.useMemo(() => msgData?.items ?? [], [msgData]);
  const assets = React.useMemo(() => libData?.items ?? [], [libData]);
  const hasPending = messages.some((m) => m.status === 'PENDING');

  // Poll while an Antigravity CLI task is running
  React.useEffect(() => {
    if (!hasPending) return;
    const timer = setInterval(() => {
      void mutateMessages();
      void mutateLibrary();
    }, 2500);
    async function handleConnectReelMcp() {
    setBusy('reel-connect');
    try {
      await api.post(apiUrl('antigravity/reel/connect'));
      toast.success('Reel Maker MCP (9001) холбогдлоо.');
      await mutateReel();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Reel MCP холбоход алдаа гарлаа');
    } finally {
      setBusy(null);
    }
  }

  async function handleGenerateReelSfx() {
    setBusy('reel-sfx');
    try {
      await api.post(apiUrl('antigravity/reel/sfx'));
      toast.success('Reel дууны эффект (SFX) шинэчлэгдлээ.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'SFX үүсгэхэд алдаа гарлаа');
    } finally {
      setBusy(null);
    }
  }

  async function handleRenderReel() {
    setBusy('reel-render');
    try {
      const comp = selectedReelComp || reelData?.compositions?.[0] || 'EplugReel';
      const res = await api.post<{ file?: string; sizeMB?: number }>(
        apiUrl('antigravity/reel/render'),
        { compositionId: comp, outputFile: `${comp.toLowerCase()}.mp4` },
      );
      toast.success(`Рендер амжилттай (${res.sizeMB ?? '?'} MB).`);
      if (res.file) setActiveReelFile(res.file);
      await mutateReel();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Видео рендер хийхэд алдаа гарлаа');
    } finally {
      setBusy(null);
    }
  }

  return () => clearInterval(timer);
  }, [hasPending, mutateMessages, mutateLibrary]);

  async function handleSaveConfig() {
    setBusy('save-cfg');
    try {
      await api.put('antigravity/config', {
        figmaFileKey: figmaFileKey.trim(),
        figmaMcpUrl: figmaMcpUrl.trim(),
        ...(figmaToken.trim() ? { figmaToken: figmaToken.trim() } : {}),
        autoConnectMcp,
        requireApproval,
      });
      setFigmaToken('');
      toast.success('Antigravity & Figma тохиргоо хадгалагдлаа');
      await mutateStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Алдаа гарлаа');
    } finally {
      setBusy(null);
    }
  }

  async function handleConnectMcp() {
    setBusy('mcp');
    try {
      const res = await api.post<{ connected: boolean; note: string }>('antigravity/mcp/connect', {
        figmaMcpUrl: figmaMcpUrl.trim(),
        ...(figmaToken.trim() ? { figmaToken: figmaToken.trim() } : {}),
      });
      setFigmaToken('');
      toast.success(res.note || 'Figma MCP холбогдлоо');
      await mutateStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'MCP холбож чадсангүй');
    } finally {
      setBusy(null);
    }
  }

  async function handleSendPrompt(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    setBusy('chat');
    try {
      await api.post('antigravity/chat', {
        message: prompt.trim(),
        figmaFileKey: figmaFileKey.trim() || undefined,
      });
      setPrompt('');
      await mutateMessages();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Команд илгээж чадсангүй');
    } finally {
      setBusy(null);
    }
  }

  async function handleDecision(messageId: string, approve: boolean) {
    setBusy(`dec-${messageId}`);
    try {
      await api.post(`antigravity/messages/${messageId}/decision`, { approve });
      await mutateMessages();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Алдаа гарлаа');
    } finally {
      setBusy(null);
    }
  }

  async function handleClearChat() {
    setBusy('clear-chat');
    try {
      await api.del('antigravity/messages');
      await mutateMessages();
    } finally {
      setBusy(null);
    }
  }

  async function handleUploadAsset(file: File | null) {
    if (!file) return;
    setBusy('upload');
    try {
      const form = new FormData();
      form.append('image', file);
      if (figmaFileKey.trim()) form.append('figmaFileKey', figmaFileKey.trim());

      const res = await fetch(apiUrl('antigravity/library/upload'), {
        method: 'POST',
        body: form,
        cache: 'no-store',
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(payload.error || 'Зураг нэмж чадсангүй');
      toast.success('Figma сан руу зураг нэмэгдлээ');
      await mutateLibrary();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Алдаа гарлаа');
    } finally {
      setBusy(null);
    }
  }

  async function handleCreateFbPost(assetId: string, publishImmediately: boolean) {
    if (!fbCaption.trim()) {
      toast.error('Facebook постын текст оруулна уу');
      return;
    }
    setBusy(publishImmediately ? 'fb-pub' : 'fb-draft');
    try {
      await api.post(`antigravity/library/${assetId}/to-facebook`, {
        caption: fbCaption.trim(),
        publishImmediately,
      });
      toast.success(
        publishImmediately
          ? 'Зураг Facebook Page рүү шууд нийтлэгдлээ'
          : 'Facebook пост ноорог үүслээ (Постын түүхээс харах боломжтой)',
      );
      setSelectedAssetId(null);
      setFbCaption('');
      if (onPostCreated) await onPostCreated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Пост үүсгэж чадсангүй');
    } finally {
      setBusy(null);
    }
  }

  async function handleDeleteAsset(assetId: string) {
    setBusy(`del-${assetId}`);
    try {
      await api.del(`antigravity/library/${assetId}`);
      if (selectedAssetId === assetId) setSelectedAssetId(null);
      await mutateLibrary();
    } finally {
      setBusy(null);
    }
  }

  async function handleConnectReelMcp() {
    setBusy('reel-connect');
    try {
      await api.post(apiUrl('antigravity/reel/connect'));
      toast.success('Reel Maker MCP (9001) холбогдлоо.');
      await mutateReel();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Reel MCP холбоход алдаа гарлаа');
    } finally {
      setBusy(null);
    }
  }

  async function handleGenerateReelSfx() {
    setBusy('reel-sfx');
    try {
      await api.post(apiUrl('antigravity/reel/sfx'));
      toast.success('Reel дууны эффект (SFX) шинэчлэгдлээ.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'SFX үүсгэхэд алдаа гарлаа');
    } finally {
      setBusy(null);
    }
  }

  async function handleRenderReel() {
    setBusy('reel-render');
    try {
      const comp = selectedReelComp || reelData?.compositions?.[0] || 'EplugReel';
      const res = await api.post<{ file?: string; sizeMB?: number }>(
        apiUrl('antigravity/reel/render'),
        { compositionId: comp, outputFile: `${comp.toLowerCase()}.mp4` },
      );
      toast.success(`Рендер амжилттай (${res.sizeMB ?? '?'} MB).`);
      if (res.file) setActiveReelFile(res.file);
      await mutateReel();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Видео рендер хийхэд алдаа гарлаа');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* MCP & Server Connection Bar */}
      <Card>
        <CardHeader
          title="Antigravity CLI & Figma MCP Холболт"
          description="Сервер дээрх Antigravity (`agy`) болон Figma MCP-г автоматаар эсвэл гар аргаар холбох"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={statusData?.agyInstalled ? 'ok' : 'warn'}>
                {statusData?.agyInstalled
                  ? `agy: ${statusData.agyVersion || 'Бэлэн'}`
                  : 'agy CLI суулгаагүй'}
              </Badge>
              <Badge tone={statusData?.mcpConfigured && statusData?.hasFigmaToken ? 'ok' : 'warn'}>
                {statusData?.mcpConfigured
                  ? statusData?.hasFigmaToken
                    ? 'Figma MCP: Холбогдсон'
                    : 'Figma MCP: Токен дутуу'
                  : 'Figma MCP: Холбогдоогүй'}
              </Badge>
            </div>
          }
        />
        <CardBody className="space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
            <Field label="Figma File Key">
              <Input
                value={figmaFileKey}
                onChange={(e) => setFigmaFileKey(e.target.value)}
                placeholder="Ж: h06BK50w9jSfvK0kXvazDz"
              />
            </Field>
            <Field label="Figma MCP URL">
              <Input
                value={figmaMcpUrl}
                onChange={(e) => setFigmaMcpUrl(e.target.value)}
                placeholder="https://mcp.figma.com/mcp"
              />
            </Field>
            <Field label="Figma Access Token (figd_...)">
              <Input
                type="password"
                value={figmaToken}
                onChange={(e) => setFigmaToken(e.target.value)}
                placeholder={statusData?.hasFigmaToken ? '•••••••• (хадгалсан)' : 'figd_...'}
              />
            </Field>
            <Field label="Автомат холболт & Зөвшөөрөл">
              <div className="flex flex-wrap gap-3 pt-1">
                <label className="flex h-9 items-center gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoConnectMcp}
                    onChange={(e) => setAutoConnectMcp(e.target.checked)}
                    className="accent-[var(--color-brand)]"
                  />
                  <span>Figma MCP автоматаар</span>
                </label>
                <label className="flex h-9 items-center gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireApproval}
                    onChange={(e) => setRequireApproval(e.target.checked)}
                    className="accent-[var(--color-brand)]"
                  />
                  <span>Зөвшөөрөл асуух</span>
                </label>
              </div>
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={busy !== null}
              onClick={handleConnectMcp}
            >
              <Link2 className="h-4 w-4" />
              {busy === 'mcp' ? 'Холбож байна...' : 'Figma MCP Холбох'}
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={busy !== null}
              onClick={handleSaveConfig}
            >
              Тохиргоо хадгалах
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy !== null}
              onClick={() => mutateStatus()}
            >
              <RefreshCw className="h-4 w-4" /> Шалгах
            </Button>
          </div>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Left: Free Chat & Command Console */}
        <Card className="flex flex-col">
          <CardHeader
            title="Antigravity Чат & Команд"
            description="Figma постер үүсгэх, засах, эсвэл чөлөөтэй команд өгөх"
            actions={
              messages.length > 0 ? (
                <Button size="sm" variant="ghost" disabled={busy !== null} onClick={handleClearChat}>
                  <Trash2 className="h-3.5 w-3.5" /> Цэвэрлэх
                </Button>
              ) : null
            }
          />
          <CardBody className="flex flex-1 flex-col gap-3">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_COMMANDS.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => setPrompt(cmd)}
                  className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] px-2.5 py-1 text-xs text-[var(--color-fg-muted)] hover:text-[var(--color-fg)]"
                >
                  {cmd}
                </button>
              ))}
            </div>

            <div className="h-80 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3 space-y-2.5">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[var(--color-fg-muted)] space-y-1.5">
                  <Bot className="h-7 w-7 text-[var(--color-brand)] opacity-80" />
                  <p>Эндээс Antigravity-д чөлөөтэй команд өгч болно.</p>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl p-3 text-xs whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'ml-8 bg-[var(--color-brand)] text-white'
                        : m.status === 'ERROR'
                        ? 'mr-8 border border-rose-500/30 bg-rose-500/10 text-rose-400'
                        : 'mr-8 border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-fg)]'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between text-[10px] opacity-75">
                      <span>{m.role === 'user' ? 'Та' : 'Antigravity'}</span>
                      <span>{m.status === 'PENDING' ? 'Ажиллаж байна...' : formatDateTime(m.createdAt)}</span>
                    </div>
                    {m.content}
                    {m.status === 'AWAITING_APPROVAL' && (
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={busy !== null}
                          onClick={() => handleDecision(m.id, true)}
                        >
                          Зөвшөөрөх (Allow)
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy !== null}
                          onClick={() => handleDecision(m.id, false)}
                        >
                          Татгалзах (Decline)
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleSendPrompt} className="space-y-2">
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ж: Зайсан станцын постерыг Figma дээр үүсгээд сан руу хадгал..."
                className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-fg)] outline-none focus:border-[var(--color-brand)]"
              />
              <Button type="submit" variant="primary" disabled={busy !== null} className="w-full justify-center">
                <Sparkles className="h-4 w-4" />
                {busy === 'chat' ? 'Илгээж байна...' : 'Команд илгээх'}
              </Button>
            </form>
          </CardBody>
        </Card>

        {/* Right: Figma Image Library */}
        <Card>
          <CardHeader
            title="Figma Зургийн Сан"
            description="Figma дээр үүссэн болон оруулсан постерууд — 1 товшилтоор Facebook пост болгох"
            actions={
              <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] px-3 text-xs font-semibold hover:bg-[var(--color-surface)]">
                <Upload className="h-3.5 w-3.5" />
                <span>{busy === 'upload' ? 'Хуулж байна...' : 'Зураг нэмэх'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadAsset(e.target.files?.[0] ?? null);
                    e.currentTarget.value = '';
                  }}
                />
              </label>
            }
          />
          <CardBody>
            {assets.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center text-xs text-[var(--color-fg-muted)] space-y-2">
                <ImageIcon className="h-8 w-8 text-[var(--color-brand)] opacity-70" />
                <p>Одоогоор хадгалсан Figma постер алга. Дээрх &quot;Зураг нэмэх&quot; эсвэл чатаар үүсгэнэ үү.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {assets.map((asset) => {
                  const isSelected = selectedAssetId === asset.id;
                  async function handleConnectReelMcp() {
    setBusy('reel-connect');
    try {
      await api.post(apiUrl('antigravity/reel/connect'));
      toast.success('Reel Maker MCP (9001) холбогдлоо.');
      await mutateReel();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Reel MCP холбоход алдаа гарлаа');
    } finally {
      setBusy(null);
    }
  }

  async function handleGenerateReelSfx() {
    setBusy('reel-sfx');
    try {
      await api.post(apiUrl('antigravity/reel/sfx'));
      toast.success('Reel дууны эффект (SFX) шинэчлэгдлээ.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'SFX үүсгэхэд алдаа гарлаа');
    } finally {
      setBusy(null);
    }
  }

  async function handleRenderReel() {
    setBusy('reel-render');
    try {
      const comp = selectedReelComp || reelData?.compositions?.[0] || 'EplugReel';
      const res = await api.post<{ file?: string; sizeMB?: number }>(
        apiUrl('antigravity/reel/render'),
        { compositionId: comp, outputFile: `${comp.toLowerCase()}.mp4` },
      );
      toast.success(`Рендер амжилттай (${res.sizeMB ?? '?'} MB).`);
      if (res.file) setActiveReelFile(res.file);
      await mutateReel();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Видео рендер хийхэд алдаа гарлаа');
    } finally {
      setBusy(null);
    }
  }

  return (
                    <div
                      key={asset.id}
                      className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)] flex flex-col"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={resolveLibraryMediaUrl(asset.imageUrl)}
                        alt={asset.title}
                        className="h-44 w-full object-cover bg-black/20"
                      />
                      <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="truncate text-xs font-semibold text-[var(--color-fg)]">
                            {asset.title}
                          </div>
                          <div className="text-[11px] text-[var(--color-fg-muted)]">
                            {formatDateTime(asset.createdAt)}
                          </div>
                        </div>

                        {isSelected ? (
                          <div className="space-y-2 pt-1">
                            <textarea
                              rows={3}
                              value={fbCaption}
                              onChange={(e) => setFbCaption(e.target.value)}
                              placeholder="Facebook постын текст..."
                              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-2 text-xs text-[var(--color-fg)] outline-none focus:border-[var(--color-brand)]"
                            />
                            <div className="flex flex-wrap gap-1.5">
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busy !== null}
                                onClick={() => handleCreateFbPost(asset.id, false)}
                                className="flex-1 justify-center"
                              >
                                Ноорог
                              </Button>
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={busy !== null}
                                onClick={() => handleCreateFbPost(asset.id, true)}
                                className="flex-1 justify-center"
                              >
                                <Send className="h-3 w-3" /> Нийтлэх
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setSelectedAssetId(null)}
                              >
                                Болих
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 pt-1">
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => {
                                setSelectedAssetId(asset.id);
                                setFbCaption(asset.title);
                              }}
                              className="flex-1 justify-center"
                            >
                              <Send className="h-3 w-3" /> FB Пост болгох
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busy !== null}
                              onClick={() => handleDeleteAsset(asset.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Reel Maker Studio (Port 9001) */}
      <Card>
        <CardHeader
          title="Reel Maker Studio (9001)"
          description="Сервер дээрх Remotion + FFmpeg 9:16 видео рендер"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={reelData?.online ? 'ok' : 'danger'}>
                {reelData?.online ? `Online (${reelData.port})` : 'Offline (9001)'}
              </Badge>
              <Badge tone={reelData?.mcpConfigured ? 'brand' : 'warn'}>
                {reelData?.mcpConfigured ? 'MCP холбогдсон' : 'MCP холбоогүй'}
              </Badge>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy !== null}
                onClick={handleConnectReelMcp}
              >
                <Link2 className="h-3.5 w-3.5" />
                {busy === 'reel-connect' ? 'Холбож байна...' : 'Reel MCP холбох'}
              </Button>
            </div>
          }
        />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={selectedReelComp}
              onChange={(e) => setSelectedReelComp(e.target.value)}
              className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-fg)] outline-none focus:border-[var(--color-brand)]"
            >
              {(reelData?.compositions?.length ? reelData.compositions : ['EplugReel']).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <Button
              size="sm"
              variant="secondary"
              disabled={busy !== null || !reelData?.online}
              onClick={handleGenerateReelSfx}
            >
              <Volume2 className="h-3.5 w-3.5" />
              {busy === 'reel-sfx' ? 'SFX үүсгэж байна...' : 'SFX шинэчлэх'}
            </Button>

            <Button
              size="sm"
              variant="primary"
              disabled={busy !== null || !reelData?.online}
              onClick={handleRenderReel}
            >
              <Film className="h-3.5 w-3.5" />
              {busy === 'reel-render' ? 'Рендер хийж байна...' : 'MP4 Рендер хийх'}
            </Button>

            <Button
              size="sm"
              variant="ghost"
              disabled={busy !== null}
              onClick={() => mutateReel()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>

          {(() => {
            const files = reelData?.renderedFiles || [];
            const previewFile = activeReelFile || files[0]?.file;
            if (!previewFile) {
              return (
                <div className="rounded-xl border border-dashed border-[var(--color-border)] p-6 text-center text-xs text-[var(--color-fg-muted)]">
                  Рендер хийсэн видео алга. &quot;MP4 Рендер хийх&quot; товчийг дарна уу.
                </div>
              );
            }
            const mediaUrl = apiUrl(`antigravity/reel/media/${encodeURIComponent(previewFile)}`);
            return (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-black flex items-center justify-center">
                  <video
                    key={mediaUrl}
                    src={mediaUrl}
                    controls
                    className="max-h-[420px] w-auto"
                  />
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[var(--color-fg-muted)]">
                    Бэлэн болсон файлууд
                  </div>
                  {files.map((item) => (
                    <div
                      key={item.file}
                      className="flex items-center justify-between rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)] px-3 py-2"
                    >
                      <button
                        type="button"
                        onClick={() => setActiveReelFile(item.file)}
                        className="text-left text-xs font-semibold text-[var(--color-fg)] hover:text-[var(--color-brand)]"
                      >
                        {item.file} ({item.sizeMB} MB)
                      </button>
                      <a
                        href={apiUrl(`antigravity/reel/media/${encodeURIComponent(item.file)}`)}
                        download={item.file}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] px-2.5 py-1 text-xs font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface)]"
                      >
                        <Download className="h-3.5 w-3.5" /> Татах
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </CardBody>
      </Card>
    </div>
  );
}

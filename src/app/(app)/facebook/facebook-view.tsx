'use client';

import * as React from 'react';
import useSWR from 'swr';
import { toast } from 'sonner';
import {
  Bot,
  CheckCircle2,
  Download,
  ExternalLink,
  Image as ImageIcon,
  MessageSquare,
  RefreshCw,
  Send,
  Settings,
  Share2,
  Sparkles,
  Trash2,
  Workflow,
} from 'lucide-react';
import { api, apiUrl, fetcher } from '@/lib/client';
import { AntigravityStudio } from './antigravity-studio';
import { formatDateTime } from '@/lib/format';
import { StatCard, StatGrid } from '@/components/stat-card';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Select } from '@/components/ui/primitives';
import { Tabs, TabCount } from '@/components/ui/tabs';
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

interface FacebookConfigDto {
  id: string;
  pageId: string;
  pageName: string;
  n8nWebhookUrl: string;
  n8nSecret: string;
  metaVerifyToken: string;
  autoPostEnabled: boolean;
  autoReplyComments: boolean;
  autoReplyMessenger: boolean;
  autoPostOnNewStation: boolean;
  scheduleMode: 'OFF' | 'DAILY' | 'WEEKLY';
  scheduleHour: number;
  defaultTone: string;
  brandContext: string;
  cloudflareAccountId?: string;
  lastPublishedAt?: string;
}

interface ConfigResponse {
  config: FacebookConfigDto;
  hasPageToken: boolean;
  hasGeminiKey: boolean;
  hasCloudflareAi: boolean;
}

interface FacebookPostItem {
  id: string;
  topic: string;
  prompt?: string;
  caption: string;
  imageUrl?: string;
  status: 'GENERATING' | 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'FAILED';
  source: 'ADMIN_GEMINI' | 'ADMIN_MANUAL' | 'N8N';
  fbPostId?: string;
  fbPermalink?: string;
  fbIsPublished?: boolean;
  fbIsHidden?: boolean;
  fbVerifiedAt?: string;
  error?: string;
  publishedAt?: string;
  createdAt: string;
  createdBy?: string;
  metrics?: { likes: number; comments: number; shares: number; syncedAt?: string };
}

interface FacebookInsightsResponse {
  page: { name?: string; fanCount: number; followersCount: number } | null;
  totals: { likes: number; comments: number; shares: number };
}

interface FacebookInteractionItem {
  id: string;
  channel: 'COMMENT' | 'MESSENGER';
  senderName?: string;
  senderId?: string;
  incomingText: string;
  replyText?: string;
  status: 'REPLIED' | 'FAILED';
  error?: string;
  createdAt: string;
}

const TOPIC_PRESETS = [
  'Шөнийн хямдралтай цэнэглэлтийн тариф (00:00–06:00)',
  'Eplug 120kW+ хурдан цэнэглэгчийн давуу тал ба байршил',
  'Цахилгаан машины батерейг зөв арчлах 3 зөвлөгөө',
  'QPay болон Toki ашиглан хялбар цэнэглэх заавар',
  'Өвлийн улиралд цахилгаан машин цэнэглэхэд анхаарах зүйлс',
];

function resolveMediaUrl(url: string): string {
  const match = url.match(/\/(?:uploads\/facebook|facebook\/media)\/([^/?#]+)/);
  if (match?.[1]) {
    return apiUrl(`facebook/media/${match[1]}`);
  }
  return url;
}

export function FacebookView() {
  const [tab, setTab] = React.useState<'studio' | 'antigravity' | 'history' | 'interactions' | 'settings'>('studio');
  const [busy, setBusy] = React.useState<string | null>(null);

  // Studio state
  const [composerMode, setComposerMode] = React.useState<'ai' | 'manual'>('ai');
  const [topic, setTopic] = React.useState(TOPIC_PRESETS[0]);
  const [customPrompt, setCustomPrompt] = React.useState('');
  const [tone, setTone] = React.useState<'friendly' | 'professional' | 'promo'>('friendly');
  const [generateImage, setGenerateImage] = React.useState(true);
  const [activeDraft, setActiveDraft] = React.useState<FacebookPostItem | null>(null);
  const [draftCaption, setDraftCaption] = React.useState('');

  // Manual post composer state
  const [manualTopic, setManualTopic] = React.useState('');
  const [manualCaption, setManualCaption] = React.useState('');
  const [manualImageFile, setManualImageFile] = React.useState<File | null>(null);
  const [manualImagePreview, setManualImagePreview] = React.useState<string | null>(null);

  // Config state
  const [pageId, setPageId] = React.useState('');
  const [pageName, setPageName] = React.useState('Eplug.mn');
  const [pageAccessToken, setPageAccessToken] = React.useState('');
  const [geminiApiKey, setGeminiApiKey] = React.useState('');
  const [cloudflareAccountId, setCloudflareAccountId] = React.useState('');
  const [cloudflareApiToken, setCloudflareApiToken] = React.useState('');
  const [n8nWebhookUrl, setN8nWebhookUrl] = React.useState('');
  const [n8nSecret, setN8nSecret] = React.useState('');
  const [metaVerifyToken, setMetaVerifyToken] = React.useState('');
  const [autoPostEnabled, setAutoPostEnabled] = React.useState(false);
  const [autoReplyComments, setAutoReplyComments] = React.useState(false);
  const [autoReplyMessenger, setAutoReplyMessenger] = React.useState(false);
  const [autoPostOnNewStation, setAutoPostOnNewStation] = React.useState(false);
  const [scheduleMode, setScheduleMode] = React.useState<'OFF' | 'DAILY' | 'WEEKLY'>('OFF');
  const [scheduleHour, setScheduleHour] = React.useState(10);
  const [brandContext, setBrandContext] = React.useState('');

  const { data: cfgData, mutate: mutateCfg } = useSWR<ConfigResponse>(
    apiUrl('facebook/config'),
    fetcher,
  );
  const { data: postsData, mutate: mutatePosts } = useSWR<{ items: FacebookPostItem[] }>(
    apiUrl('facebook/posts'),
    fetcher,
  );
  const { data: insightsData, mutate: mutateInsights } = useSWR<FacebookInsightsResponse>(
    apiUrl('facebook/insights'),
    fetcher,
  );
  const { data: interactionsData, mutate: mutateInteractions } = useSWR<{
    items: FacebookInteractionItem[];
  }>(apiUrl('facebook/interactions'), fetcher);

  React.useEffect(() => {
    if (!cfgData?.config) return;
    const c = cfgData.config;
    setPageId(c.pageId || '');
    setPageName(c.pageName || 'Eplug.mn');
    setCloudflareAccountId(c.cloudflareAccountId || '');
    setN8nWebhookUrl(c.n8nWebhookUrl || '');
    setN8nSecret(c.n8nSecret || '');
    setMetaVerifyToken(c.metaVerifyToken || '');
    setAutoPostEnabled(Boolean(c.autoPostEnabled));
    setAutoReplyComments(Boolean(c.autoReplyComments));
    setAutoReplyMessenger(Boolean(c.autoReplyMessenger));
    setAutoPostOnNewStation(Boolean(c.autoPostOnNewStation));
    setScheduleMode(c.scheduleMode || 'OFF');
    setScheduleHour(typeof c.scheduleHour === 'number' ? c.scheduleHour : 10);
    setBrandContext(c.brandContext || '');
  }, [cfgData]);

  const posts = postsData?.items ?? [];
  const publishedCount = posts.filter((p) => p.status === 'PUBLISHED').length;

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

  React.useEffect(() => {
    if (!activeDraft || activeDraft.status !== 'GENERATING') return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const res = await api.get<{ post: FacebookPostItem }>(`facebook/posts/${activeDraft.id}`);
        if (cancelled || !res.post) return;
        if (res.post.status !== 'GENERATING') {
          setActiveDraft(res.post);
          setDraftCaption(res.post.caption);
          if (res.post.status === 'DRAFT') {
            toast.success('Gemini AI пост ба зураг бэлэн боллоо');
          } else if (res.post.status === 'FAILED') {
            toast.error(res.post.error || 'Gemini AI үүсгэж чадсангүй');
          }
          void mutatePosts();
        }
      } catch {
        // retry on next interval
      }
    }, 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeDraft, mutatePosts]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    await runAction('generate', async () => {
      const res = await api.post<{ post: FacebookPostItem }>('facebook/generate', {
        topic: topic.trim(),
        customPrompt: customPrompt.trim() || undefined,
        tone,
        generateImage,
      });
      setActiveDraft(res.post);
      setDraftCaption(res.post.caption);
      if (res.post.status === 'GENERATING') {
        toast.info('Gemini AI текст & зураг бэлдэж эхэллээ...');
      } else {
        toast.success('Gemini AI пост ба зураг бэлэн боллоо');
      }
      await mutatePosts();
    });
  }

  function handleSelectManualImage(file: File | null) {
    if (manualImagePreview) URL.revokeObjectURL(manualImagePreview);
    setManualImageFile(file);
    setManualImagePreview(file ? URL.createObjectURL(file) : null);
  }

  async function handleCreateManual(publishImmediately: boolean) {
    if (!manualCaption.trim()) {
      toast.error('Постын текст оруулна уу');
      return;
    }
    await runAction(publishImmediately ? 'manual-publish' : 'manual-draft', async () => {
      const form = new FormData();
      form.append('caption', manualCaption.trim());
      if (manualTopic.trim()) form.append('topic', manualTopic.trim());
      form.append('publishImmediately', String(publishImmediately));
      if (manualImageFile) form.append('image', manualImageFile);

      const res = await fetch(apiUrl('facebook/posts'), {
        method: 'POST',
        body: form,
        cache: 'no-store',
      });
      const payload = (await res.json().catch(() => ({}))) as {
        post?: FacebookPostItem;
        error?: string;
      };
      if (!res.ok || !payload.post) {
        throw new Error(payload.error || `Пост хадгалж чадсангүй (${res.status})`);
      }

      setActiveDraft(payload.post);
      setDraftCaption(payload.post.caption);
      setManualTopic('');
      setManualCaption('');
      handleSelectManualImage(null);
      toast.success(
        publishImmediately
          ? 'Пост Facebook Page рүү амжилттай нийтлэгдлээ'
          : 'Гар аргаар нэмсэн пост ноорог хадгалагдлаа',
      );
      await mutatePosts();
      if (publishImmediately) await mutateCfg();
    });
  }

  async function handleSaveDraftCaption() {
    if (!activeDraft) return;
    await runAction('save-caption', async () => {
      const res = await api.patch<{ post: FacebookPostItem }>(
        `facebook/posts/${activeDraft.id}`,
        { caption: draftCaption },
      );
      setActiveDraft(res.post);
      toast.success('Текст хадгалагдлаа');
      await mutatePosts();
    });
  }

  async function handleRegenerateImage(postId: string) {
    await runAction(`regen-${postId}`, async () => {
      const res = await api.post<{ post: FacebookPostItem }>(
        `facebook/posts/${postId}/regenerate-image`,
        {},
      );
      if (activeDraft?.id === postId) setActiveDraft(res.post);
      toast.success('Шинэ AI зураг үүсгэгдлээ');
      await mutatePosts();
    });
  }

  async function handlePublish(postId: string) {
    await runAction(`pub-${postId}`, async () => {
      // Save edited caption first if publishing active draft
      if (activeDraft?.id === postId && draftCaption !== activeDraft.caption) {
        await api.patch(`facebook/posts/${postId}`, { caption: draftCaption });
      }
      const res = await api.post<{ post: FacebookPostItem }>(`facebook/posts/${postId}/publish`, {});
      if (activeDraft?.id === postId) setActiveDraft(res.post);
      toast.success('Facebook Page рүү амжилттай нийтлэгдлээ');
      await mutatePosts();
      await mutateCfg();
    });
  }

  async function handleRepublish(postId: string) {
    await runAction(`repub-${postId}`, async () => {
      const res = await api.post<{ post: FacebookPostItem; oldDeleted?: boolean }>(
        `facebook/posts/${postId}/republish`,
        {},
      );
      if (activeDraft?.id === postId) setActiveDraft(res.post);
      toast.success(
        res.oldDeleted
          ? 'Хуучин пост устгагдаж, шинээр нийтлэгдлээ'
          : 'Facebook Page рүү шинээр нийтлэгдлээ',
      );
      await mutatePosts();
      await mutateCfg();
    });
  }

  async function handleSendN8n(postId: string) {
    await runAction(`n8n-${postId}`, async () => {
      await api.post(`facebook/posts/${postId}/send-n8n`, {});
      toast.success('n8n Webhook рүү амжилттай илгээгдлээ');
    });
  }

  async function handleDelete(postId: string) {
    await runAction(`del-${postId}`, async () => {
      await api.del(`facebook/posts/${postId}`);
      if (activeDraft?.id === postId) {
        setActiveDraft(null);
        setDraftCaption('');
      }
      toast.success('Устгагдлаа');
      await mutatePosts();
    });
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    await runAction('save-config', async () => {
      await api.put('facebook/config', {
        pageId,
        pageName,
        ...(pageAccessToken.trim() ? { pageAccessToken: pageAccessToken.trim() } : {}),
        ...(geminiApiKey.trim() ? { geminiApiKey: geminiApiKey.trim() } : {}),
        cloudflareAccountId: cloudflareAccountId.trim(),
        ...(cloudflareApiToken.trim() ? { cloudflareApiToken: cloudflareApiToken.trim() } : {}),
        n8nWebhookUrl,
        n8nSecret,
        metaVerifyToken,
        autoPostEnabled,
        autoReplyComments,
        autoReplyMessenger,
        autoPostOnNewStation,
        scheduleMode,
        scheduleHour,
        brandContext,
      });
      setPageAccessToken('');
      setGeminiApiKey('');
      setCloudflareApiToken('');
      toast.success('Facebook & n8n тохиргоо хадгалагдлаа');
      await mutateCfg();
    });
  }

  async function handleDownloadWorkflow() {
    await runAction('download-n8n', async () => {
      const res = await fetcher<{ workflow: Record<string, unknown> }>(
        apiUrl('facebook/n8n-workflow'),
      );
      const blob = new Blob([JSON.stringify(res.workflow, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'eplug-gemini-facebook-n8n.json';
      a.click();
      URL.revokeObjectURL(url);
      toast.success('n8n Workflow JSON татагдлаа');
    });
  }

  async function handleSyncComments() {
    await runAction('sync-comments', async () => {
      const res = await api.post<{ checkedPosts: number; replied: number }>(
        'facebook/sync-comments',
        {},
      );
      toast.success(`${res.checkedPosts} пост шалгаж, ${res.replied} сэтгэгдэлд AI хариуллаа`);
      await mutateInteractions();
    });
  }

  return (
    <div className="space-y-5">
      {/* KPI Overview */}
      <StatGrid>
        <StatCard
          label="Facebook Page"
          value={
            insightsData?.page
              ? `${insightsData.page.followersCount.toLocaleString()} дагагч`
              : cfgData?.hasPageToken && cfgData?.config?.pageId
              ? 'Холбогдсон'
              : 'Тохируулаагүй'
          }
          sub={cfgData?.config?.pageName || 'Eplug'}
          icon={Share2}
          tone={cfgData?.hasPageToken && cfgData?.config?.pageId ? 'ok' : 'warn'}
        />
        <StatCard
          label="Постын хандалт"
          value={
            insightsData?.totals
              ? `${insightsData.totals.likes + insightsData.totals.comments + insightsData.totals.shares}`
              : 0
          }
          sub={
            insightsData?.totals
              ? `👍 ${insightsData.totals.likes} · 💬 ${insightsData.totals.comments} · 🔁 ${insightsData.totals.shares}`
              : 'Нийт хариу үйлдэл'
          }
          icon={CheckCircle2}
          tone="info"
        />
        <StatCard
          label="Gemini AI"
          value={cfgData?.hasGeminiKey ? 'Идэвхтэй' : 'Түлхүүр дутуу'}
          sub="Текст + Зураг + AI Туслах"
          icon={Sparkles}
          tone={cfgData?.hasGeminiKey ? 'brand' : 'warn'}
        />
        <StatCard
          label="AI Хариулсан"
          value={interactionsData?.items?.length ?? 0}
          sub="Сэтгэгдэл & Messenger"
          icon={MessageSquare}
          tone="ok"
        />
      </StatGrid>

      <Tabs
        items={[
          { key: 'studio', label: '✨ AI Пост Үүсгэгч' },
          {
            key: 'history',
            label: '📋 Постын түүх',
            badge: posts.length ? <TabCount>{posts.length}</TabCount> : undefined,
          },
          {
            key: 'interactions',
            label: '💬 Сэтгэгдэл & Messenger AI',
            badge: interactionsData?.items?.length ? (
              <TabCount>{interactionsData.items.length}</TabCount>
            ) : undefined,
          },
          { key: 'settings', label: '⚙️ Facebook & Автоматжуулалт' },
          { key: 'antigravity', label: '🤖 Antigravity & Figma' },
        ]}
        value={tab}
        onChange={(k) => setTab(k as typeof tab)}
      />

      {tab === 'antigravity' && (
        <AntigravityStudio
          onPostCreated={async () => {
            await mutatePosts();
            await mutateCfg();
          }}
        />
      )}

      {/* ================================================================= */}
      {/* TAB 1: GEMINI AI STUDIO                                           */}
      {/* ================================================================= */}
      {tab === 'studio' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Left: Prompt & Generation Controls OR Manual Post */}
          <Card>
            <CardHeader
              title={composerMode === 'ai' ? 'Gemini AI Контент Үүсгэгч' : 'Гар аргаар пост нэмэх'}
              description={
                composerMode === 'ai'
                  ? 'Сүлжээний бодит өгөгдлөөс суурилсан Монгол пост + AI зураг'
                  : 'Өөрийн бэлдсэн текст болон постер зургийг оруулж нийтлэх'
              }
            />
            <CardBody>
              <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)] p-1">
                <button
                  type="button"
                  onClick={() => setComposerMode('ai')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    composerMode === 'ai'
                      ? 'bg-[var(--color-surface)] text-[var(--color-fg)] shadow-sm'
                      : 'text-[var(--color-fg-muted)] hover:text-[var(--color-fg)]'
                  }`}
                >
                  ✨ Gemini AI
                </button>
                <button
                  type="button"
                  onClick={() => setComposerMode('manual')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    composerMode === 'manual'
                      ? 'bg-[var(--color-surface)] text-[var(--color-fg)] shadow-sm'
                      : 'text-[var(--color-fg-muted)] hover:text-[var(--color-fg)]'
                  }`}
                >
                  ✍️ Гар аргаар
                </button>
              </div>

              {composerMode === 'manual' ? (
                <div className="space-y-4">
                  <Field label="Гарчиг / Тэмдэглэл (заавал биш)">
                    <Input
                      value={manualTopic}
                      onChange={(e) => setManualTopic(e.target.value)}
                      placeholder="Ж: eplug.mn × charger.mn хамтын ажиллагаа"
                    />
                  </Field>

                  <Field label="Постын текст (Caption)">
                    <textarea
                      rows={5}
                      value={manualCaption}
                      onChange={(e) => setManualCaption(e.target.value)}
                      placeholder="Facebook дээр гарах постын текстийг энд бичнэ үү..."
                      className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-fg)] outline-none focus:border-[var(--color-brand)]"
                    />
                  </Field>

                  <Field label="Постер / Зураг оруулах (заавал биш, 5MB хүртэл)">
                    <div className="space-y-2">
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={(e) => handleSelectManualImage(e.target.files?.[0] ?? null)}
                        className="block w-full text-xs text-[var(--color-fg-muted)] file:mr-3 file:rounded-lg file:border file:border-[var(--color-border)] file:bg-[var(--color-surface-2)] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[var(--color-fg)] hover:file:bg-[var(--color-surface)]"
                      />
                      {manualImagePreview && (
                        <div className="relative overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)]">
                          <img
                            src={manualImagePreview}
                            alt="Сонгосон зураг"
                            className="max-h-56 w-full object-contain"
                          />
                          <button
                            type="button"
                            onClick={() => handleSelectManualImage(null)}
                            className="absolute right-2 top-2 rounded-lg bg-black/70 px-2 py-1 text-[11px] font-medium text-white hover:bg-black"
                          >
                            Зураг арилгах
                          </button>
                        </div>
                      )}
                    </div>
                  </Field>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy !== null}
                      onClick={() => handleCreateManual(false)}
                      className="flex-1 justify-center"
                    >
                      {busy === 'manual-draft' ? 'Хадгалж байна...' : 'Ноорог хадгалах'}
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      disabled={busy !== null}
                      onClick={() => handleCreateManual(true)}
                      className="flex-1 justify-center"
                    >
                      <Send className="h-4 w-4" />
                      {busy === 'manual-publish' ? 'Нийтэлж байна...' : 'Шууд нийтлэх'}
                    </Button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleGenerate} className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-medium text-[var(--color-fg-muted)]">
                    Бэлэн сэдвүүд (1 товшилтоор сонгох)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {TOPIC_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTopic(preset)}
                        className={`rounded-lg border px-2.5 py-1 text-xs transition ${
                          topic === preset
                            ? 'border-[var(--color-brand)] bg-[var(--color-brand-soft)] text-[var(--color-brand)] font-semibold'
                            : 'border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-fg-muted)] hover:text-[var(--color-fg)]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <Field label="Постын сэдэв">
                  <Input
                    required
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Ж: Шөнийн цэнэглэлтийн тариф..."
                  />
                </Field>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Өнгө аяс">
                    <Select
                      value={tone}
                      onChange={(e) => setTone(e.target.value as typeof tone)}
                    >
                      <option value="friendly">Найрсаг, энгийн</option>
                      <option value="professional">Мэргэжлийн, албан</option>
                      <option value="promo">Урамшуулал, маркетинг</option>
                    </Select>
                  </Field>

                  <Field label="AI Зураг үүсгэх">
                    <label className="flex h-9 items-center gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generateImage}
                        onChange={(e) => setGenerateImage(e.target.checked)}
                        className="accent-[var(--color-brand)]"
                      />
                      <span>Nano Banana 2.1 AI зураг</span>
                    </label>
                  </Field>
                </div>

                <Field label="Нэмэлт заавар (заавал биш)">
                  <textarea
                    rows={3}
                    value={customPrompt}
                    onChange={(e) => setCustomPrompt(e.target.value)}
                    placeholder="Ж: Зайсан Хилл станцыг онцолж бичээрэй, төгсгөлд нь апп татах уриалга оруулаарай..."
                    className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-fg)] outline-none focus:border-[var(--color-brand)]"
                  />
                </Field>

                <Button
                  type="submit"
                  variant="primary"
                  disabled={busy !== null}
                  className="w-full justify-center"
                >
                  <Sparkles className="h-4 w-4" />
                  {busy === 'generate'
                    ? 'Gemini AI бэлдэж байна (10–20 сек)...'
                    : 'AI Текст & Зураг үүсгэх'}
                </Button>
              </form>
              )}
            </CardBody>
          </Card>

          {/* Right: Live Facebook Post Preview & Publish */}
          <Card>
            <CardHeader
              title="Урьдчилж харах & Нийтлэх"
              description={
                activeDraft
                  ? `Төлөв: ${activeDraft.status}`
                  : 'Зүүн талд сэдвээ сонгоод AI пост үүсгэнэ үү'
              }
              actions={
                activeDraft ? (
                  <Badge
                    tone={
                      activeDraft.status === 'PUBLISHED'
                        ? 'ok'
                        : activeDraft.status === 'FAILED'
                        ? 'danger'
                        : 'info'
                    }
                  >
                    {activeDraft.status}
                  </Badge>
                ) : null
              }
            />
            <CardBody>
              {!activeDraft ? (
                <div className="flex flex-col items-center justify-center py-16 text-center text-xs text-[var(--color-fg-muted)] space-y-2">
                  <Bot className="h-8 w-8 text-[var(--color-brand)] opacity-70" />
                  <p>Gemini AI-аар үүсгэсэн пост энд шууд харагдана.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-[var(--color-fg-muted)]">
                        Facebook Постын текст (засаж болно)
                      </label>
                      {draftCaption !== activeDraft.caption && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy !== null}
                          onClick={handleSaveDraftCaption}
                        >
                          Текстийг хадгалах
                        </Button>
                      )}
                    </div>
                    <textarea
                      rows={6}
                      value={draftCaption}
                      onChange={(e) => setDraftCaption(e.target.value)}
                      className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm leading-relaxed text-[var(--color-fg)] outline-none focus:border-[var(--color-brand)]"
                    />
                  </div>

                  {activeDraft.imageUrl && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[var(--color-fg-muted)] flex items-center gap-1.5">
                          <ImageIcon className="h-3.5 w-3.5" /> Үүсгэсэн AI зураг
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy !== null}
                          onClick={() => handleRegenerateImage(activeDraft.id)}
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              busy === `regen-${activeDraft.id}` ? 'animate-spin' : ''
                            }`}
                          />
                          Зураг дахин үүсгэх
                        </Button>
                      </div>
                      <div className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-black/20">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={resolveMediaUrl(activeDraft.imageUrl)}
                          alt={activeDraft.topic}
                          className="w-full max-h-72 object-cover"
                        />
                      </div>
                    </div>
                  )}

                  {activeDraft.status === 'PUBLISHED' && (
                    <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs space-y-1">
                      <div className="font-semibold text-emerald-400">
                        Graph API: {activeDraft.fbIsPublished === false ? 'Unpublished' : 'Published'}
                        {activeDraft.fbIsHidden ? ' · Hidden' : ' · Not hidden'}
                      </div>
                      <div className="text-[var(--color-fg-muted)]">
                        Анхаар: Meta App нь Development/Unpublished горимд байвал зөвхөн App Role-той хэрэглэгчид л харагдана. Олон нийтэд харуулахын тулд Meta App-аа Live (Publish) горимд шилжүүлнэ үү.
                      </div>
                    </div>
                  )}

                  {activeDraft.error && (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500">
                      Алдаа: {activeDraft.error}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <Button
                      variant="primary"
                      disabled={busy !== null || activeDraft.status === 'PUBLISHED'}
                      onClick={() => handlePublish(activeDraft.id)}
                      className="flex-1 justify-center"
                    >
                      <Send className="h-4 w-4" />
                      {busy === `pub-${activeDraft.id}`
                        ? 'Нийтэлж байна...'
                        : activeDraft.status === 'PUBLISHED'
                        ? 'Нийтлэгдсэн'
                        : 'Facebook рүү нийтлэх'}
                    </Button>

                    {cfgData?.config?.n8nWebhookUrl && (
                      <Button
                        variant="secondary"
                        disabled={busy !== null}
                        onClick={() => handleSendN8n(activeDraft.id)}
                      >
                        <Workflow className="h-4 w-4" />
                        n8n-ээр илгээх
                      </Button>
                    )}

                    {activeDraft.fbPermalink && (
                      <a
                        href={activeDraft.fbPermalink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--color-border)] px-3 text-xs font-medium hover:bg-[var(--color-surface-2)]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Facebook дээр үзэх
                      </a>
                    )}
                  </div>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: POST HISTORY                                               */}
      {/* ================================================================= */}
      {tab === 'history' && (
        <Card>
          <CardHeader
            title="Facebook постын түүх"
            description="Admin AI болон n8n автоматжуулалтаар үүсгэсэн бүх пост"
            actions={
              <Button size="sm" variant="ghost" onClick={() => mutatePosts()}>
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            }
          />
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>Зураг</TH>
                  <TH>Сэдэв & Текст</TH>
                  <TH>Эх сурвалж</TH>
                  <TH>Төлөв</TH>
                  <TH>Огноо</TH>
                  <TH align="right" className="text-right">Үйлдэл</TH>
                </TR>
              </THead>
              <TBody>
                {!postsData ? (
                  <TableLoading colSpan={6} />
                ) : posts.length === 0 ? (
                  <TableEmpty colSpan={6}>Одоогоор үүсгэсэн пост алга.</TableEmpty>
                ) : (
                  posts.map((p) => (
                    <TR key={p.id}>
                      <TD>
                        {p.imageUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={p.imageUrl}
                            alt=""
                            className="h-12 w-16 rounded-lg object-cover border border-[var(--color-border)]"
                          />
                        ) : (
                          <span className="text-xs text-[var(--color-fg-subtle)]">—</span>
                        )}
                      </TD>
                      <TD className="max-w-md">
                        <div className="font-medium text-xs text-[var(--color-fg)] truncate">
                          {p.topic}
                        </div>
                        <div className="text-xs text-[var(--color-fg-muted)] line-clamp-2 mt-0.5">
                          {p.caption}
                        </div>
                        {p.error && (
                          <div className="text-[11px] text-rose-500 mt-0.5">{p.error}</div>
                        )}
                        {p.status === 'PUBLISHED' && p.metrics && (
                          <div className="text-[11px] text-[var(--color-fg-muted)] mt-1 font-mono">
                            👍 {p.metrics.likes} · 💬 {p.metrics.comments} · 🔁 {p.metrics.shares}
                          </div>
                        )}
                      </TD>
                      <TD>
                        <Badge
                          tone={
                            p.source === 'N8N'
                              ? 'info'
                              : p.source === 'ADMIN_MANUAL'
                              ? 'ok'
                              : 'brand'
                          }
                        >
                          {p.source === 'N8N'
                            ? 'n8n Auto'
                            : p.source === 'ADMIN_MANUAL'
                            ? 'Гар аргаар'
                            : 'Gemini Studio'}
                        </Badge>
                      </TD>
                      <TD>
                        <Badge
                          tone={
                            p.status === 'PUBLISHED'
                              ? 'ok'
                              : p.status === 'FAILED'
                              ? 'danger'
                              : 'warn'
                          }
                        >
                          {p.status}
                        </Badge>
                      </TD>
                      <TD className="text-xs text-[var(--color-fg-muted)] whitespace-nowrap">
                        {formatDateTime(p.publishedAt ?? p.createdAt)}
                      </TD>
                      <TD align="right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setActiveDraft(p);
                              setDraftCaption(p.caption);
                              setTab('studio');
                            }}
                          >
                            Засах
                          </Button>
                          {p.status !== 'PUBLISHED' ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy !== null}
                              onClick={() => handlePublish(p.id)}
                            >
                              Нийтлэх
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy !== null}
                              onClick={() => handleRepublish(p.id)}
                            >
                              {busy === `repub-${p.id}` ? 'Нийтэлж байна...' : 'Дахин нийтлэх'}
                            </Button>
                          )}
                          {p.fbPermalink && (
                            <a
                              href={p.fbPermalink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-8 items-center rounded-lg border border-[var(--color-border)] px-2 text-xs hover:bg-[var(--color-surface-2)]"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy !== null}
                            onClick={() => handleDelete(p.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                          </Button>
                        </div>
                      </TD>
                    </TR>
                  ))
                )}
              </TBody>
            </Table>
          </TableWrap>
        </Card>
      )}

      {/* ================================================================= */}
      {/* TAB 3: COMMENTS & MESSENGER AI LOGS                               */}
      {/* ================================================================= */}
      {tab === 'interactions' && (
        <Card>
          <CardHeader
            title="Сэтгэгдэл & Messenger AI хариултууд"
            description="Хэрэглэгчдийн асуултад Gemini AI-аар өгсөн автомат хариултын түүх"
            actions={
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy !== null}
                  onClick={handleSyncComments}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  {busy === 'sync-comments'
                    ? 'Шалгаж байна...'
                    : 'Сэтгэгдэл шалгах & Хариулах'}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => mutateInteractions()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              </div>
            }
          />
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>Суваг</TH>
                  <TH>Хэрэглэгч</TH>
                  <TH>Ирсэн зурвас / Сэтгэгдэл</TH>
                  <TH>Gemini AI хариулт</TH>
                  <TH>Төлөв</TH>
                  <TH>Огноо</TH>
                </TR>
              </THead>
              <TBody>
                {!interactionsData ? (
                  <TableLoading colSpan={6} />
                ) : interactionsData.items.length === 0 ? (
                  <TableEmpty colSpan={6}>
                    Одоогоор автомат хариу өгсөн сэтгэгдэл/чат алга.
                  </TableEmpty>
                ) : (
                  interactionsData.items.map((item) => (
                    <TR key={item.id}>
                      <TD>
                        <Badge tone={item.channel === 'MESSENGER' ? 'info' : 'brand'}>
                          {item.channel === 'MESSENGER' ? 'Messenger' : 'Сэтгэгдэл'}
                        </Badge>
                      </TD>
                      <TD className="text-xs font-medium">
                        {item.senderName || item.senderId || '—'}
                      </TD>
                      <TD className="max-w-xs text-xs text-[var(--color-fg)]">
                        {item.incomingText}
                      </TD>
                      <TD className="max-w-md text-xs text-[var(--color-fg-muted)]">
                        {item.replyText || item.error || '—'}
                      </TD>
                      <TD>
                        <Badge tone={item.status === 'REPLIED' ? 'ok' : 'danger'}>
                          {item.status}
                        </Badge>
                      </TD>
                      <TD className="text-xs text-[var(--color-fg-muted)] whitespace-nowrap">
                        {formatDateTime(item.createdAt)}
                      </TD>
                    </TR>
                  ))
                )}
              </TBody>
            </Table>
          </TableWrap>
        </Card>
      )}

      {/* ================================================================= */}
      {/* TAB 4: SETTINGS & N8N WORKFLOW                                    */}
      {/* ================================================================= */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="Facebook Page & Gemini AI Тохиргоо"
              description="Page Access Token болон API түлхүүрүүд сервер дээр нууцлагдмал хадгалагдана"
            />
            <CardBody>
              <form onSubmit={handleSaveConfig} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Facebook Page ID">
                    <Input
                      value={pageId}
                      onChange={(e) => setPageId(e.target.value)}
                      placeholder="Ж: 123456789012345"
                    />
                  </Field>
                  <Field label="Page нэр">
                    <Input
                      value={pageName}
                      onChange={(e) => setPageName(e.target.value)}
                      placeholder="Eplug.mn"
                    />
                  </Field>
                </div>

                <Field
                  label={`Facebook Page Access Token (${
                    cfgData?.hasPageToken ? 'Хадгалагдсан — солих бол шинийг оруулна уу' : 'Тохируулаагүй'
                  })`}
                >
                  <Input
                    type="password"
                    value={pageAccessToken}
                    onChange={(e) => setPageAccessToken(e.target.value)}
                    placeholder="EAA..."
                  />
                </Field>

                <Field
                  label={`Gemini API Key (${
                    cfgData?.hasGeminiKey ? 'Идэвхтэй — солих бол шинийг оруулна уу' : 'Тохируулаагүй'
                  })`}
                >
                  <Input
                    type="password"
                    value={geminiApiKey}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                    placeholder="AIza..."
                  />
                </Field>

                <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)]/30 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-[var(--color-fg)]">
                        Cloudflare Workers AI (Үнэгүй зураг үүсгэгч — FLUX.1)
                      </p>
                      <p className="text-[11px] text-[var(--color-fg-muted)]">
                        Өдөрт 10,000 neurons үнэгүй. Тохируулбал зураг үүсгэлтэд эхэлж ашиглагдана.
                      </p>
                    </div>
                    <Badge tone={cfgData?.hasCloudflareAi ? 'brand' : 'warn'}>
                      {cfgData?.hasCloudflareAi ? 'Идэвхтэй' : 'Тохируулаагүй'}
                    </Badge>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Cloudflare Account ID">
                      <Input
                        value={cloudflareAccountId}
                        onChange={(e) => setCloudflareAccountId(e.target.value)}
                        placeholder="32-char hex Account ID"
                      />
                    </Field>
                    <Field
                      label={`Workers AI API Token (${
                        cfgData?.hasCloudflareAi ? 'Хадгалагдсан' : 'Оруулна уу'
                      })`}
                    >
                      <Input
                        type="password"
                        value={cloudflareApiToken}
                        onChange={(e) => setCloudflareApiToken(e.target.value)}
                        placeholder="Cloudflare API Token"
                      />
                    </Field>
                  </div>
                </div>

                <Field label="Брэндийн үндсэн заавар (AI System Context)">
                  <textarea
                    rows={3}
                    value={brandContext}
                    onChange={(e) => setBrandContext(e.target.value)}
                    className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-xs text-[var(--color-fg)] outline-none focus:border-[var(--color-brand)]"
                  />
                </Field>

                <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)]/40 p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--color-fg)]">
                      Суурилагдсан автомат хуваарь (n8n шаардахгүй)
                    </span>
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoPostEnabled}
                        onChange={(e) => setAutoPostEnabled(e.target.checked)}
                        className="accent-[var(--color-brand)]"
                      />
                      <span>Идэвхтэй</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Давтамж">
                      <Select
                        value={scheduleMode}
                        onChange={(e) => setScheduleMode(e.target.value as typeof scheduleMode)}
                      >
                        <option value="OFF">Унтраалттай</option>
                        <option value="DAILY">Өдөр бүр</option>
                        <option value="WEEKLY">Долоо хоног бүр</option>
                      </Select>
                    </Field>
                    <Field label="Нийтлэх цаг (Улаанбаатар)">
                      <Input
                        type="number"
                        min={0}
                        max={23}
                        value={scheduleHour}
                        onChange={(e) => setScheduleHour(Number(e.target.value))}
                      />
                    </Field>
                  </div>

                  <div className="space-y-2 border-t border-[var(--color-border)] pt-3">
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoReplyComments}
                        onChange={(e) => setAutoReplyComments(e.target.checked)}
                        className="accent-[var(--color-brand)]"
                      />
                      <span>Постын сэтгэгдэлд Gemini AI автоматаар хариулах</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoReplyMessenger}
                        onChange={(e) => setAutoReplyMessenger(e.target.checked)}
                        className="accent-[var(--color-brand)]"
                      />
                      <span>Facebook Messenger чатад Gemini AI автоматаар хариулах</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoPostOnNewStation}
                        onChange={(e) => setAutoPostOnNewStation(e.target.checked)}
                        className="accent-[var(--color-brand)]"
                      />
                      <span>Шинэ цэнэглэх станц нэмэгдэхэд автоматаар пост нийтлэх</span>
                    </label>
                  </div>
                </div>

                <Button type="submit" variant="primary" disabled={busy === 'save-config'}>
                  <Settings className="h-4 w-4" /> Тохиргоо хадгалах
                </Button>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="n8n Автоматжуулалт (Workflow)"
              description="n8n ашиглан өдөр бүр автоматаар Gemini AI пост + зураг үүсгэж Facebook рүү нийтлэх"
            />
            <CardBody className="space-y-4">
              <Field label="n8n Webhook URL (Admin-аас n8n рүү илгээхэд ашиглана)">
                <Input
                  value={n8nWebhookUrl}
                  onChange={(e) => setN8nWebhookUrl(e.target.value)}
                  placeholder="https://n8n.eplug.mn/webhook/facebook-post"
                />
              </Field>

              <Field label="n8n Secret (x-eplug-secret header)">
                <Input
                  value={n8nSecret}
                  onChange={(e) => setN8nSecret(e.target.value)}
                  className="font-mono text-xs"
                />
              </Field>

              <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)]/60 p-3.5 space-y-2 text-xs">
                <div className="font-semibold text-[var(--color-fg)]">
                  Meta Page Webhook (Сэтгэгдэл & Messenger AI):
                </div>
                <div className="font-mono text-[11px] text-[var(--color-fg-muted)] break-all">
                  Callback URL: https://eplug.mn/api/facebook/webhook
                </div>
                <div className="font-mono text-[11px] text-[var(--color-fg-muted)] break-all">
                  Verify Token: {metaVerifyToken || '...'}
                </div>
                <p className="text-[11px] text-[var(--color-fg-muted)] leading-relaxed">
                  Meta App Dashboard → Webhooks дээр Page-ийн <strong>feed</strong> болон{' '}
                  <strong>messages</strong>-ийг subscribe хийснээр сэтгэгдэл, чат ирмэгц Gemini AI шууд хариулна.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)]/60 p-3.5 space-y-2 text-xs">
                <div className="font-semibold text-[var(--color-fg)]">
                  n8n Schedule Trigger → Eplug Auto-Post API:
                </div>
                <div className="font-mono text-[11px] text-[var(--color-fg-muted)] break-all">
                  POST /api/facebook/n8n/auto-post
                </div>
                <div className="font-mono text-[11px] text-[var(--color-fg-muted)]">
                  Header: x-eplug-secret: {n8nSecret || '...'}
                </div>
                <p className="text-[11px] text-[var(--color-fg-muted)] leading-relaxed">
                  Доорх товчоор бэлэн n8n Workflow JSON-г татаж аваад n8n дээрээ{' '}
                  <strong>Import from File</strong> хийхэд өдөр бүр 10:00 цагт автоматаар Gemini AI зураг+текст бэлдэж Facebook Page рүү нийтэлдэг болно.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleDownloadWorkflow}
                  disabled={busy === 'download-n8n'}
                >
                  <Download className="h-4 w-4" /> n8n Workflow JSON татах
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  onClick={handleSaveConfig}
                  disabled={busy === 'save-config'}
                >
                  Хадгалах
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}

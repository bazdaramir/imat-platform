import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Play, RotateCcw, Trash2, Upload } from 'lucide-react';
import {
  formatNumber,
  type ExamListItemDto,
  type Paginated,
  type TagDto,
  type VideoAdminDto,
  type VideoSettings,
} from '@imat/shared';
import {
  api,
  ApiError,
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmModal,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  t,
  Textarea,
  useDocumentTitle,
  useToast,
  VideoPlayer,
  type MessageKey,
} from '@imat/ui';

const mb = (b: number | null) => (b === null ? '' : `${formatNumber(b / 1024 / 1024, 1)} MB`);
const mmss = (s: number | null) =>
  s === null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function VideosPage() {
  useDocumentTitle(t('video.title'), t('app.adminDocTitle'));
  const qc = useQueryClient();
  const toast = useToast();
  const [upload, setUpload] = useState(false);
  const [preview, setPreview] = useState<VideoAdminDto | null>(null);
  const [del, setDel] = useState<VideoAdminDto | null>(null);

  const list = useQuery({
    queryKey: ['videos'],
    queryFn: () => api<VideoAdminDto[]>('/admin/videos'),
    // While something is being converted, look again every few seconds.
    refetchInterval: (q) =>
      q.state.data?.some((v) => v.status === 'UPLOADED' || v.status === 'PROCESSING')
        ? 3000
        : false,
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['videos'] });
  const fail = (e: ApiError) => toast.error(e.message);
  const patch = useMutation<unknown, ApiError, { id: string; body: object }>({
    mutationFn: ({ id, body }) => api(`/admin/videos/${id}`, { method: 'PATCH', body }),
    onSuccess: refresh,
    onError: fail,
  });
  const retry = useMutation<unknown, ApiError, string>({
    mutationFn: (id) => api(`/admin/videos/${id}/retry`, { method: 'POST' }),
    onSuccess: refresh,
    onError: fail,
  });
  const remove = useMutation<unknown, ApiError, string>({
    mutationFn: (id) => api(`/admin/videos/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDel(null);
      refresh();
    },
    onError: fail,
  });

  return (
    <>
      <PageHeader
        title={t('video.title')}
        description={t('video.admin.description')}
        actions={
          <Button
            icon={<Upload className="h-4 w-4" />}
            data-testid="video-upload"
            onClick={() => setUpload(true)}
          >
            {t('video.admin.upload')}
          </Button>
        }
      />
      <WatermarkSettings />
      <Card className="mt-4 overflow-hidden">
        {list.isLoading ? (
          <div className="p-6">
            <Spinner />
          </div>
        ) : !list.data?.length ? (
          <EmptyState title={t('video.admin.empty')} />
        ) : (
          <ul className="divide-y divide-line" data-testid="video-rows">
            {list.data.map((v) => (
              <li
                key={v.id}
                data-testid="video-row"
                data-video-title={v.title}
                className="flex flex-col gap-2 px-4 py-3 text-sm lg:flex-row lg:items-center"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">{v.title}</p>
                  <p className="text-xs text-ink-muted">
                    {[v.sourceName, mb(v.sourceBytes), mmss(v.durationS)]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p className="mt-1 flex flex-wrap gap-1">
                    {v.accessExam ? <Badge>{v.accessExam.title}</Badge> : null}
                    {v.accessTags.map((tg) => (
                      <Badge key={tg.id} color={tg.color}>
                        {tg.name}
                      </Badge>
                    ))}
                  </p>
                  {v.error ? <p className="mt-1 text-xs text-danger-ink">{v.error}</p> : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    tone={
                      v.status === 'READY'
                        ? 'success'
                        : v.status === 'FAILED'
                          ? 'danger'
                          : 'neutral'
                    }
                  >
                    <span data-testid="video-status">
                      {t(`video.admin.status.${v.status}` as MessageKey)}
                    </span>
                  </Badge>
                  {v.status === 'READY' ? (
                    <Badge tone={v.published ? 'success' : 'neutral'}>
                      {v.published ? t('video.admin.published') : t('video.admin.draft')}
                    </Badge>
                  ) : null}
                  {v.status === 'READY' ? (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Play className="h-4 w-4" />}
                        data-testid="video-preview"
                        onClick={() => setPreview(v)}
                      >
                        {t('video.admin.preview')}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={
                          v.published ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />
                        }
                        data-testid="video-publish"
                        loading={patch.isPending}
                        onClick={() =>
                          patch.mutate({ id: v.id, body: { published: !v.published } })
                        }
                      >
                        {v.published ? t('video.admin.unpublish') : t('video.admin.publish')}
                      </Button>
                    </>
                  ) : null}
                  {v.status === 'FAILED' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<RotateCcw className="h-4 w-4" />}
                      onClick={() => retry.mutate(v.id)}
                    >
                      {t('video.admin.retry')}
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`${t('common.delete')} ${v.title}`}
                    data-testid="video-delete"
                    onClick={() => setDel(v)}
                  >
                    <Trash2 className="h-4 w-4 text-danger-ink" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <UploadModal open={upload} onClose={() => setUpload(false)} onDone={refresh} />
      <Modal
        open={preview !== null}
        onClose={() => setPreview(null)}
        title={preview?.title ?? ''}
        size="lg"
      >
        {preview ? <VideoPlayer videoId={preview.id} /> : null}
      </Modal>
      <ConfirmModal
        open={del !== null}
        title={t('common.delete')}
        body={t('video.admin.deleteConfirm')}
        confirmLabel={t('common.delete')}
        danger
        loading={remove.isPending}
        onClose={() => setDel(null)}
        onConfirm={() => del && remove.mutate(del.id)}
      />
    </>
  );
}

function WatermarkSettings() {
  const toast = useToast();
  const qc = useQueryClient();
  const s = useQuery({
    queryKey: ['video-settings'],
    queryFn: () => api<VideoSettings>('/admin/video-settings'),
  });
  const [draft, setDraft] = useState<VideoSettings | null>(null);
  const cur = draft ?? s.data;
  const save = useMutation<VideoSettings, ApiError>({
    mutationFn: () => api('/admin/video-settings', { method: 'PUT', body: cur }),
    onSuccess: () => {
      setDraft(null);
      void qc.invalidateQueries({ queryKey: ['video-settings'] });
      toast.success(t('video.admin.saved'));
    },
  });
  if (!cur) return null;
  return (
    <Card className="p-4">
      <h2 className="mb-3 font-semibold text-ink">{t('video.admin.settings')}</h2>
      <div className="grid gap-3 md:grid-cols-[2fr_1fr_auto] md:items-end">
        <Field
          label={t('video.admin.globalTemplate')}
          hint={t('video.admin.templateHint')}
          error={save.error?.fieldError('watermarkTemplate') ?? save.error?.message}
        >
          {(id) => (
            <Input
              id={id}
              dir="ltr"
              value={cur.watermarkTemplate}
              data-testid="wm-template"
              onChange={(e) => setDraft({ ...cur, watermarkTemplate: e.target.value })}
            />
          )}
        </Field>
        <Field label={t('video.admin.mask')}>
          {(id) => (
            <Select
              id={id}
              value={cur.nationalIdMask}
              data-testid="wm-mask"
              onChange={(e) =>
                setDraft({
                  ...cur,
                  nationalIdMask: e.target.value as VideoSettings['nationalIdMask'],
                })
              }
            >
              <option value="FULL">{t('video.admin.maskFull')}</option>
              <option value="LAST4">{t('video.admin.maskLast4')}</option>
            </Select>
          )}
        </Field>
        <Button
          loading={save.isPending}
          disabled={!draft}
          data-testid="wm-save"
          onClick={() => save.mutate()}
        >
          {t('common.save')}
        </Button>
      </div>
      <p className="mt-3 text-xs text-ink-muted">{t('video.admin.honest')}</p>
    </Card>
  );
}

function UploadModal({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [examId, setExamId] = useState('');
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [template, setTemplate] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const exams = useQuery({
    queryKey: ['exams', 'all-for-picker'],
    queryFn: () => api<Paginated<ExamListItemDto>>('/admin/exams?pageSize=100'),
    enabled: open,
  });
  const tags = useQuery({
    queryKey: ['tags'],
    queryFn: () => api<TagDto[]>('/admin/tags'),
    enabled: open,
  });
  const send = useMutation<unknown, ApiError>({
    mutationFn: () => {
      const fd = new FormData();
      // The details come first so the server can stream the file straight to disk.
      fd.append(
        'meta',
        JSON.stringify({
          title,
          description: description || null,
          accessExamId: examId || null,
          accessTagIds: tagIds,
          watermarkTemplate: template.trim() || null,
        }),
      );
      fd.append('file', file!);
      return api('/admin/videos', { method: 'POST', body: fd });
    },
    onSuccess: () => {
      setTitle('');
      setDescription('');
      setExamId('');
      setTagIds([]);
      setTemplate('');
      setFile(null);
      onDone();
      onClose();
    },
  });
  return (
    <Modal
      open={open}
      onClose={send.isPending ? () => undefined : onClose}
      title={t('video.admin.upload')}
      footer={
        <Button
          loading={send.isPending}
          disabled={!title.trim() || !file}
          data-testid="video-send"
          onClick={() => send.mutate()}
        >
          {send.isPending ? t('video.admin.uploading') : t('video.admin.upload')}
        </Button>
      }
    >
      <div className="space-y-3">
        <Field
          label={t('video.admin.file')}
          hint={t('video.admin.maxHint')}
          error={send.error?.message}
        >
          {(id) => (
            <input
              id={id}
              type="file"
              accept=".mp4,.mov,.mkv,.webm,.m4v,video/*"
              data-testid="video-file"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm"
            />
          )}
        </Field>
        <Field label={t('video.admin.titleLabel')}>
          {(id) => (
            <Input
              id={id}
              value={title}
              maxLength={200}
              data-testid="video-title"
              onChange={(e) => setTitle(e.target.value)}
            />
          )}
        </Field>
        <Field label={t('users.notes')} optional>
          {(id) => (
            <Textarea
              id={id}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          )}
        </Field>
        <Field label={t('video.admin.exam')} hint={t('video.admin.accessHint')}>
          {(id) => (
            <Select
              id={id}
              value={examId}
              data-testid="video-exam"
              onChange={(e) => setExamId(e.target.value)}
            >
              <option value="">{t('video.admin.noExam')}</option>
              {exams.data?.items.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div>
          <p className="mb-1 text-sm font-medium text-ink">{t('video.admin.tags')}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {tags.data?.map((tg) => (
              <Checkbox
                key={tg.id}
                label={tg.name}
                checked={tagIds.includes(tg.id)}
                onChange={(e) =>
                  setTagIds((l) =>
                    e.target.checked ? [...l, tg.id] : l.filter((x) => x !== tg.id),
                  )
                }
              />
            ))}
          </div>
        </div>
        <Field label={t('video.admin.template')} hint={t('video.admin.templateHint')} optional>
          {(id) => (
            <Input
              id={id}
              dir="ltr"
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
            />
          )}
        </Field>
      </div>
    </Modal>
  );
}

import { z } from 'zod';
import './zod-config';

/** Exam-analysis videos (CR-01 §8). HLS + AES-128, personal moving watermark. */

export const VIDEO_STATUSES = ['UPLOADED', 'PROCESSING', 'READY', 'FAILED'] as const;
export type VideoStatus = (typeof VIDEO_STATUSES)[number];

export const WATERMARK_TOKENS = ['full_name', 'national_id', 'username'] as const;
export const DEFAULT_WATERMARK_TEMPLATE = '{full_name} · {national_id} · {username}';
export const NATIONAL_ID_MASKS = ['FULL', 'LAST4'] as const;
export type NationalIdMask = (typeof NATIONAL_ID_MASKS)[number];

/** The watermark moves to a new random position every 5–10 seconds. */
export const WATERMARK_MOVE_MS = { min: 5_000, max: 10_000 } as const;

export const watermarkTemplateSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine(
    (s) =>
      [...s.matchAll(/\{(\w+)\}/g)].every((m) =>
        (WATERMARK_TOKENS as readonly string[]).includes(m[1]!),
      ),
    `Only these placeholders are allowed: ${WATERMARK_TOKENS.map((t) => `{${t}}`).join(', ')}`,
  );

export const videoSettingsSchema = z.object({
  watermarkTemplate: watermarkTemplateSchema,
  nationalIdMask: z.enum(NATIONAL_ID_MASKS),
});
export type VideoSettings = z.infer<typeof videoSettingsSchema>;
export const DEFAULT_VIDEO_SETTINGS: VideoSettings = {
  watermarkTemplate: DEFAULT_WATERMARK_TEMPLATE,
  nationalIdMask: 'FULL',
};

export const videoMetaSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  accessExamId: z.string().uuid().nullable().optional(),
  accessTagIds: z.array(z.string().uuid()).max(50).optional(),
  /** Overrides the global template for this video; null = use the global one. */
  watermarkTemplate: watermarkTemplateSchema.nullable().optional(),
  published: z.boolean().optional(),
});
export type VideoMetaInput = z.infer<typeof videoMetaSchema>;

export const maskForWatermark = (id: string, mask: NationalIdMask): string =>
  mask === 'LAST4' && id.length > 4 ? `${'•'.repeat(id.length - 4)}${id.slice(-4)}` : id;

export function renderWatermark(
  template: string,
  v: { fullName: string; nationalId: string | null; username: string; mask: NationalIdMask },
): string {
  const values: Record<string, string> = {
    full_name: v.fullName,
    national_id: v.nationalId ? maskForWatermark(v.nationalId, v.mask) : '–',
    username: v.username,
  };
  return template.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? '');
}

export interface VideoAdminDto {
  id: string;
  title: string;
  description: string | null;
  status: VideoStatus;
  error: string | null;
  published: boolean;
  durationS: number | null;
  sourceName: string | null;
  sourceBytes: number | null;
  accessExam: { id: string; title: string } | null;
  accessTags: { id: string; name: string; color: string | null }[];
  watermarkTemplate: string | null;
  createdAt: string;
}

export interface VideoListItemDto {
  id: string;
  title: string;
  description: string | null;
  durationS: number | null;
  examTitle: string | null;
}

export interface VideoSessionDto {
  /** Master playlist, signed for a few minutes; renew before `expiresAt`. */
  playlistUrl: string;
  token: string;
  expiresAt: string;
  /** Key endpoint (needs the session cookie). */
  keyUrl: string;
  watermark: { text: string; moveMinMs: number; moveMaxMs: number };
}

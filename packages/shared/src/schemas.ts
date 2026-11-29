import { z } from 'zod';
import './zod-config';
import { APP_AUDIENCES, REGIONS, ROLES, USER_STATUSES } from './enums';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './username';

const trimmed = (max: number) => z.string().trim().min(1, 'Required').max(max);

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH);

export const loginSchema = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  /** Optional: when given, the role must match that section. The unified sign-in page omits it. */
  app: z.enum(APP_AUDIENCES).optional(),
  /** Staff with two-step sign-in: the 6-digit code from the authenticator app, or a recovery code. */
  totpCode: z.string().trim().min(6).max(32).optional(),
  /** Non-browser clients (future Telegram/Bale Mini App) may request the token in the body. */
  issueBearerToken: z.boolean().optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  newPassword: passwordSchema,
});

/** A Telegram username, with or without the @ or the t.me/ link; '' or null = none. */
export const telegramUsernameSchema = z
  .string()
  .trim()
  .max(100)
  .transform((v) => v.replace(/^(https?:\/\/)?(t\.me\/|@)/i, ''))
  .refine(
    (v) => v === '' || /^[A-Za-z0-9_]{4,32}$/.test(v),
    'Use the Telegram username, like @name_123',
  )
  .nullable()
  .optional();

export const createUserSchema = z
  .object({
    firstName: trimmed(100),
    lastName: trimmed(100),
    phone: z.string().trim().max(32).optional().nullable(),
    username: z.string().trim().min(1).max(64),
    role: z.enum(ROLES),
    homeRegion: z.enum(REGIONS).default('IR'),
    tagIds: z.array(z.string().uuid()).max(100).default([]),
    notes: z.string().max(2000).optional().nullable(),
    telegramUsername: telegramUsernameSchema,
    /** The university the candidate applies to (used to filter and export rankings). */
    universityId: z.string().uuid().optional().nullable(),
    password: passwordSchema.optional(),
    generatePassword: z.boolean().optional(),
    mustChangePassword: z.boolean().optional(),
  })
  .refine((v) => Boolean(v.password) !== Boolean(v.generatePassword), {
    message: 'Provide a password or choose "generate"',
    path: ['password'],
  });
export type CreateUserInput = z.infer<typeof createUserSchema>;

/** Reset a password: leave it out to get a generated temporary one, or choose the new password. */
export const resetPasswordSchema = z
  .object({ password: passwordSchema.optional() })
  .strict()
  .default({});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const updateUserSchema = z.object({
  firstName: trimmed(100).optional(),
  lastName: trimmed(100).optional(),
  phone: z.string().trim().max(32).optional().nullable(),
  username: z.string().trim().min(1).max(64).optional(),
  role: z.enum(ROLES).optional(),
  homeRegion: z.enum(REGIONS).optional(),
  tagIds: z.array(z.string().uuid()).max(100).optional(),
  notes: z.string().max(2000).optional().nullable(),
  universityId: z.string().uuid().optional().nullable(),
  telegramUsername: telegramUsernameSchema,
  mustChangePassword: z.boolean().optional(),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const USER_SORT_FIELDS = [
  'createdAt',
  'username',
  'lastName',
  'firstName',
  'lastLoginAt',
] as const;

export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
  q: z.string().trim().max(100).optional(),
  role: z.enum(ROLES).optional(),
  scope: z.enum(['candidates', 'admins', 'all']).default('all'),
  status: z.enum(USER_STATUSES).optional(),
  tagId: z.string().uuid().optional(),
  homeRegion: z.enum(REGIONS).optional(),
  sort: z.enum(USER_SORT_FIELDS).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export const bulkTagSchema = z.object({
  userIds: z.array(z.string().uuid()).min(1).max(5000),
  tagIds: z.array(z.string().uuid()).min(1).max(50),
  action: z.enum(['add', 'remove']),
});

const color = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a hex value like #3366ff')
  .optional()
  .nullable();

export const createTagSchema = z.object({
  name: trimmed(60),
  color,
  description: z.string().max(500).optional().nullable(),
});
export const updateTagSchema = createTagSchema.partial();

export const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  actorId: z.string().uuid().optional(),
  entity: z.string().trim().max(60).optional(),
  action: z.string().trim().max(60).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

/** Columns of the bulk-import template (A1 / §5.4). */
export const IMPORT_COLUMNS = [
  'first_name',
  'last_name',
  'phone',
  'username',
  'telegram',
  'password',
  'tags',
  'home_region',
] as const;

/** Confirms a 6-digit code (setup, disabling). */
export const mfaCodeSchema = z.object({ code: z.string().trim().min(6).max(32) });
export const mfaDisableSchema = z.object({
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  code: z.string().trim().min(6).max(32),
});

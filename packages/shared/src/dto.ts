import type { Region, Role, UserStatus, JobStatus } from './enums';

export interface TagDto {
  id: string;
  name: string;
  color: string | null;
  description: string | null;
  userCount?: number;
}

/** `phone` is present ONLY for SUPER_ADMIN viewers (A9). */
export interface UserDto {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  phone?: string | null;
  role: Role;
  status: UserStatus;
  homeRegion: Region;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  notes?: string | null;
  /** Super Admin only (CR1). The full ID is revealed through an audited call. */
  nationalIdMasked?: string | null;
  email?: string | null;
  university?: string | null;
  universityId?: string | null;
  telegramUsername?: string | null;
  registrationSource?: 'ADMIN' | 'SELF';
  tags: TagDto[];
  createdAt: string;
  updatedAt: string;
}

export interface MfaStatusDto {
  /** Two-step sign-in is switched on for this account. */
  enabled: boolean;
  /** Staff must have it (policy) and do not yet: only the setup screen is usable. */
  setupRequired: boolean;
  /** The policy requires it for staff: it cannot be switched off by the user. */
  enforced: boolean;
  recoveryCodesLeft: number;
}

export interface MeDto {
  user: UserDto;
  region: Region;
  /** Staff accounts only. */
  mfa?: MfaStatusDto;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ImportRowError {
  row: number;
  field: string;
  message: string;
}

export interface ImportPreviewRow {
  row: number;
  firstName: string;
  lastName: string;
  phone: string;
  username: string;
  hasPassword: boolean;
  /** Telegram username without @ (empty = none). */
  telegram: string;
  tags: string[];
  homeRegion: Region;
  errors: ImportRowError[];
}

export interface ImportResultRow {
  row: number;
  username: string;
  ok: boolean;
  message?: string;
}

export interface ImportJobDto {
  id: string;
  status: JobStatus;
  total: number;
  ok: number;
  failed: number;
  generatePasswords: boolean;
  invalidRows: number;
  newTags: string[];
  rows: ImportPreviewRow[];
  results: ImportResultRow[];
  credentialsAvailable: boolean;
  createdAt: string;
}

export interface AuditEntryDto {
  id: string;
  actor: { id: string; username: string; firstName: string; lastName: string } | null;
  action: string;
  entity: string;
  entityId: string | null;
  diff: unknown;
  ip: string | null;
  at: string;
}

export interface DashboardDto {
  candidates: number;
  activeCandidates: number;
  admins: number;
  tags: number;
}

export interface PublicConfigDto {
  region: Region;
  brandName: string;
  candidateUrl: string;
  adminUrl: string;
  peerCandidateUrl: string | null;
  defaultTimeZone: string;
  /** Logo easter eggs on the candidate site (admin switch `ui.easter_eggs_enabled`, default on). */
  easterEggsEnabled: boolean;
}

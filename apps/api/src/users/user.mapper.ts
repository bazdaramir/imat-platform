import type { Tag, University, User, UserTag } from '@prisma/client';
import { maskNationalId } from '@imat/shared';
import type { Role, TagDto, UserDto } from '@imat/shared';

export type UserWithTags = User & {
  tags: (UserTag & { tag: Tag })[];
  university?: University | null;
};

export const userInclude = { tags: { include: { tag: true } }, university: true } as const;

/** Set by CryptoService at start-up so the mapper can mask without owning any key material. */
let decryptNationalId: ((blob: Uint8Array) => string) | null = null;
export const registerNationalIdDecryptor = (fn: (blob: Uint8Array) => string) => {
  decryptNationalId = fn;
};

export function toTagDto(t: Tag, userCount?: number): TagDto {
  return {
    id: t.id,
    name: t.name,
    color: t.color,
    description: t.description,
    ...(userCount !== undefined ? { userCount } : {}),
  };
}

/**
 * The single mapper from a user row to an API payload.
 * `phone` and `notes` are included ONLY for SUPER_ADMIN viewers (A9 / §5.4).
 */
export function toUserDto(u: UserWithTags, viewerRole: Role): UserDto {
  const dto: UserDto = {
    id: u.id,
    firstName: u.firstName,
    lastName: u.lastName,
    username: u.username,
    role: u.role,
    status: u.status,
    homeRegion: u.homeRegion,
    mustChangePassword: u.mustChangePassword,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    tags: u.tags.map((ut) => toTagDto(ut.tag)).sort((a, b) => a.name.localeCompare(b.name, 'en')),
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  };
  if (viewerRole === 'SUPER_ADMIN') {
    dto.phone = u.phoneE164;
    dto.notes = u.notes;
    dto.email = u.email;
    dto.university = u.university?.name ?? u.universityOther ?? null;
    dto.universityId = u.universityId;
    dto.telegramUsername = u.telegramUsername;
    dto.registrationSource = u.registrationSource;
    dto.nationalIdMasked =
      u.nationalIdEnc && decryptNationalId
        ? maskNationalId(decryptNationalId(u.nationalIdEnc))
        : null;
  }
  return dto;
}

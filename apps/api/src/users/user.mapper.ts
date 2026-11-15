import type { Tag, User, UserTag } from '@prisma/client';
import type { Role, TagDto, UserDto } from '@imat/shared';

export type UserWithTags = User & { tags: (UserTag & { tag: Tag })[] };

export const userInclude = { tags: { include: { tag: true } } } as const;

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
  }
  return dto;
}

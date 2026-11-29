import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import {
  ADMIN_ROLES,
  ErrorCodes,
  isValidUsername,
  normalizeDigits,
  normalizePhone,
  normalizeUsername,
  type CreateUserInput,
  type DashboardDto,
  type ListUsersQuery,
  type Paginated,
  type UpdateUserInput,
  type UserDto,
} from '@imat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SecurityAlertService } from '../security/security-alert.service';
import { PasswordService } from '../auth/password.service';
import { SessionService } from '../auth/session.service';
import { apiError, AuthContext } from '../common/http';
import { toUserDto, userInclude, UserWithTags } from './user.mapper';

interface Actor {
  auth: AuthContext;
  ip: string;
}

/** Admins are forced to change an admin-set password; candidates get credentials via Telegram (see ASSUMPTIONS). */
export const defaultMustChange = (role: Role) => role !== 'CANDIDATE';

function isUniqueViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly alerts: SecurityAlertService,
  ) {}

  // ───────────── validation helpers ─────────────

  validateUsername(raw: string): string {
    const username = normalizeUsername(raw);
    if (!isValidUsername(username)) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.VALIDATION,
        'Username must be 3–32 characters: letters, digits, dot, dash or underscore.',
        { issues: [{ path: 'username', message: 'Invalid username' }] },
      );
    }
    return username;
  }

  validatePhone(raw: string | null | undefined, _role?: Role): string | null {
    // Optional since CR-03: accounts are made from a Telegram chat, where there may be no phone number.
    if (!raw || !raw.trim()) return null;
    const phone = normalizePhone(raw);
    if (!phone) {
      throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, 'Invalid phone number.', {
        issues: [{ path: 'phone', message: 'Invalid phone number' }],
      });
    }
    return phone;
  }

  private async assertTagsExist(tagIds: string[]): Promise<void> {
    if (tagIds.length === 0) return;
    const n = await this.prisma.tag.count({ where: { id: { in: tagIds } } });
    if (n !== new Set(tagIds).size) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.VALIDATION,
        'One or more tags do not exist.',
      );
    }
  }

  private async getOrThrow(id: string): Promise<UserWithTags> {
    const u = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: userInclude,
    });
    if (!u) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'User not found.');
    return u;
  }

  private async assertNotLastSuperAdmin(user: UserWithTags): Promise<void> {
    if (user.role !== 'SUPER_ADMIN' || user.status !== 'ACTIVE') return;
    const others = await this.prisma.user.count({
      where: { role: 'SUPER_ADMIN', status: 'ACTIVE', deletedAt: null, id: { not: user.id } },
    });
    if (others === 0) {
      throw apiError(
        HttpStatus.CONFLICT,
        ErrorCodes.CONFLICT,
        'At least one active Super Admin must remain.',
      );
    }
  }

  // ───────────── queries ─────────────

  async list(q: ListUsersQuery, viewer: AuthContext): Promise<Paginated<UserDto>> {
    const where: Prisma.UserWhereInput = { deletedAt: null };
    if (q.role) where.role = q.role;
    else if (q.scope === 'candidates') where.role = 'CANDIDATE';
    else if (q.scope === 'admins') where.role = { in: [...ADMIN_ROLES] as Role[] };
    if (q.status) where.status = q.status;
    if (q.homeRegion) where.homeRegion = q.homeRegion;
    if (q.tagId) where.tags = { some: { tagId: q.tagId } };
    if (q.q) {
      const term = normalizeDigits(q.q);
      const digits = term.replace(/\D/g, '');
      const or: Prisma.UserWhereInput[] = [
        { firstName: { contains: term, mode: 'insensitive' } },
        { lastName: { contains: term, mode: 'insensitive' } },
        { username: { contains: term.toLowerCase() } },
        { telegramUsername: { contains: term.replace(/^@/, ''), mode: 'insensitive' } },
      ];
      if (digits.length >= 3) {
        // "0912…" should match "+98912…".
        or.push({ phoneE164: { contains: digits.replace(/^0+/, '') } });
      }
      const words = term.split(/\s+/).filter(Boolean);
      if (words.length >= 2) {
        or.push({
          AND: [
            { firstName: { contains: words[0], mode: 'insensitive' } },
            { lastName: { contains: words.slice(1).join(' '), mode: 'insensitive' } },
          ],
        });
      }
      where.OR = or;
    }
    const orderBy: Prisma.UserOrderByWithRelationInput[] = [
      q.sort === 'lastLoginAt'
        ? { lastLoginAt: { sort: q.order, nulls: 'last' } }
        : { [q.sort]: q.order },
      { id: 'asc' },
    ];
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: userInclude,
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      items: rows.map((r) => toUserDto(r, viewer.role)),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  async get(id: string, viewer: AuthContext): Promise<UserDto> {
    return toUserDto(await this.getOrThrow(id), viewer.role);
  }

  async dashboard(): Promise<DashboardDto> {
    const [candidates, activeCandidates, admins, tags] = await this.prisma.$transaction([
      this.prisma.user.count({ where: { role: 'CANDIDATE', deletedAt: null } }),
      this.prisma.user.count({ where: { role: 'CANDIDATE', status: 'ACTIVE', deletedAt: null } }),
      this.prisma.user.count({
        where: { role: { in: ['SUPER_ADMIN', 'QUESTION_DESIGNER'] }, deletedAt: null },
      }),
      this.prisma.tag.count(),
    ]);
    return { candidates, activeCandidates, admins, tags };
  }

  private async assertUniversity(id: string | null | undefined): Promise<void> {
    if (id && !(await this.prisma.university.findUnique({ where: { id }, select: { id: true } }))) {
      throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, 'Unknown university.', {
        issues: [{ path: 'universityId', message: 'Unknown university' }],
      });
    }
  }

  // ───────────── mutations ─────────────

  async create(
    input: CreateUserInput,
    actor: Actor,
  ): Promise<{ user: UserDto; generatedPassword?: string }> {
    const username = this.validateUsername(input.username);
    const phone = this.validatePhone(input.phone, input.role);
    await this.assertTagsExist(input.tagIds);
    await this.assertUniversity(input.universityId);
    if (!input.generatePassword) this.passwords.assertPolicy(input.role, input.password!, username);
    const plain = input.generatePassword ? this.passwords.generateFor(input.role) : input.password!;
    const passwordHash = await this.passwords.hash(plain);
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: {
            firstName: input.firstName,
            lastName: input.lastName,
            phoneE164: phone,
            username,
            passwordHash,
            role: input.role,
            homeRegion: input.homeRegion,
            notes: input.notes ?? null,
            universityId: input.universityId ?? null,
            telegramUsername: input.telegramUsername || null,
            mustChangePassword: input.mustChangePassword ?? defaultMustChange(input.role),
            tags: { create: [...new Set(input.tagIds)].map((tagId) => ({ tagId })) },
          },
          include: userInclude,
        });
        await this.audit.log(
          {
            actorId: actor.auth.userId,
            action: 'user.create',
            entity: 'user',
            entityId: u.id,
            diff: { username, role: u.role, homeRegion: u.homeRegion, tagIds: input.tagIds },
            ip: actor.ip,
          },
          tx,
        );
        return u;
      });
      if (user.role !== 'CANDIDATE') {
        await this.alerts.raise(
          'admin_created',
          { username: user.username, role: user.role, by: actor.auth.username },
          { actorId: actor.auth.userId, ip: actor.ip, subject: user.id },
        );
      }
      return {
        user: toUserDto(user, actor.auth.role),
        ...(input.generatePassword ? { generatedPassword: plain } : {}),
      };
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw apiError(
          HttpStatus.CONFLICT,
          ErrorCodes.CONFLICT,
          'This username is already taken.',
          {
            issues: [{ path: 'username', message: 'Already taken' }],
          },
        );
      }
      throw e;
    }
  }

  async update(id: string, input: UpdateUserInput, actor: Actor): Promise<UserDto> {
    const before = await this.getOrThrow(id);
    const data: Prisma.UserUpdateInput = {};
    const diff: Record<string, { from: unknown; to: unknown }> = {};
    const track = (field: string, from: unknown, to: unknown) => {
      if (to !== undefined && from !== to) diff[field] = { from, to };
    };

    const role = input.role ?? before.role;
    if (input.role && input.role !== before.role) {
      if (id === actor.auth.userId) {
        throw apiError(
          HttpStatus.CONFLICT,
          ErrorCodes.CONFLICT,
          'You cannot change your own role.',
        );
      }
      if (before.role === 'SUPER_ADMIN') await this.assertNotLastSuperAdmin(before);
      data.role = input.role;
      track('role', before.role, input.role);
    }
    if (input.username !== undefined) {
      const username = this.validateUsername(input.username);
      if (username !== before.username) {
        data.username = username;
        track('username', before.username, username);
      }
    }
    if (input.phone !== undefined || input.role !== undefined) {
      const phone =
        input.phone !== undefined
          ? this.validatePhone(input.phone, role)
          : this.validatePhone(before.phoneE164, role);
      if (phone !== before.phoneE164) {
        data.phoneE164 = phone;
        diff.phone = { from: '[changed]', to: '[changed]' };
      }
    }
    if (input.universityId) await this.assertUniversity(input.universityId);
    for (const f of [
      'firstName',
      'lastName',
      'notes',
      'universityId',
      'telegramUsername',
      'homeRegion',
      'mustChangePassword',
    ] as const) {
      const v = input[f];
      if (v !== undefined && v !== before[f]) {
        (data as Record<string, unknown>)[f] = v;
        track(f, f === 'notes' ? '[changed]' : before[f], f === 'notes' ? '[changed]' : v);
      }
    }

    let tagChange: { add: string[]; remove: string[] } | null = null;
    if (input.tagIds) {
      await this.assertTagsExist(input.tagIds);
      const current = new Set(before.tags.map((t) => t.tagId));
      const next = new Set(input.tagIds);
      const add = [...next].filter((t) => !current.has(t));
      const remove = [...current].filter((t) => !next.has(t));
      if (add.length || remove.length) tagChange = { add, remove };
    }

    if (Object.keys(data).length === 0 && !tagChange) return toUserDto(before, actor.auth.role);

    try {
      const user = await this.prisma.$transaction(async (tx) => {
        if (Object.keys(data).length) await tx.user.update({ where: { id }, data });
        if (tagChange) {
          if (tagChange.remove.length) {
            await tx.userTag.deleteMany({ where: { userId: id, tagId: { in: tagChange.remove } } });
          }
          if (tagChange.add.length) {
            await tx.userTag.createMany({
              data: tagChange.add.map((tagId) => ({ userId: id, tagId })),
              skipDuplicates: true,
            });
          }
        }
        await this.audit.log(
          {
            actorId: actor.auth.userId,
            action: 'user.update',
            entity: 'user',
            entityId: id,
            diff: { ...diff, ...(tagChange ? { tags: tagChange } : {}) },
            ip: actor.ip,
          },
          tx,
        );
        return tx.user.findUniqueOrThrow({ where: { id }, include: userInclude });
      });
      if (data.role || data.mustChangePassword !== undefined || data.username) {
        await this.sessions.invalidateUserCache(id);
      }
      // A change of role ends the person's sessions: the new rights apply to a fresh sign-in (and a fresh MFA check).
      if (data.role) await this.sessions.revokeAllForUser(id);
      if (data.role && data.role !== 'CANDIDATE' && before.role !== data.role) {
        await this.alerts.raise(
          'role_elevated',
          { username: user.username, from: before.role, to: data.role, by: actor.auth.username },
          { actorId: actor.auth.userId, ip: actor.ip, subject: id },
        );
      }
      return toUserDto(user, actor.auth.role);
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw apiError(
          HttpStatus.CONFLICT,
          ErrorCodes.CONFLICT,
          'This username is already taken.',
          {
            issues: [{ path: 'username', message: 'Already taken' }],
          },
        );
      }
      throw e;
    }
  }

  async setStatus(id: string, status: 'ACTIVE' | 'DISABLED', actor: Actor): Promise<UserDto> {
    const before = await this.getOrThrow(id);
    if (status === 'DISABLED') {
      if (id === actor.auth.userId) {
        throw apiError(
          HttpStatus.CONFLICT,
          ErrorCodes.CONFLICT,
          'You cannot deactivate your own account.',
        );
      }
      await this.assertNotLastSuperAdmin(before);
    }
    if (before.status === status) return toUserDto(before, actor.auth.role);
    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.update({ where: { id }, data: { status }, include: userInclude });
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: status === 'DISABLED' ? 'user.deactivate' : 'user.reactivate',
          entity: 'user',
          entityId: id,
          ip: actor.ip,
        },
        tx,
      );
      return u;
    });
    if (status === 'DISABLED') await this.sessions.revokeAllForUser(id);
    else await this.sessions.invalidateUserCache(id);
    return toUserDto(user, actor.auth.role);
  }

  async resetPassword(
    id: string,
    actor: Actor,
    chosen?: string,
  ): Promise<{ password: string; user: UserDto }> {
    const target = await this.getOrThrow(id);
    if (chosen) this.passwords.assertPolicy(target.role, chosen, target.username);
    const password = chosen ?? this.passwords.generateFor(target.role);
    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id },
        data: {
          passwordHash: await this.passwords.hash(password),
          // A reset password travels through chat or e-mail: whoever receives it must replace it at once,
          // candidates included (security review, Nov 2026).
          mustChangePassword: true,
        },
        include: userInclude,
      });
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: 'user.reset_password',
          entity: 'user',
          entityId: id,
          ip: actor.ip,
        },
        tx,
      );
      return u;
    });
    await this.sessions.revokeAllForUser(
      id,
      id === actor.auth.userId ? actor.auth.sessionId : undefined,
    );
    return { password, user: toUserDto(user, actor.auth.role) };
  }

  /**
   * Delete an account (soft delete, like every other removal here): it can no longer sign in and disappears from
   * the lists. Its exam attempts, orders and audit trail stay. The username, phone and national ID are released so
   * the person can register again; the national ID itself is erased from this row.
   */
  async remove(id: string, actor: Actor): Promise<{ deleted: true }> {
    const before = await this.getOrThrow(id);
    if (id === actor.auth.userId) {
      throw apiError(
        HttpStatus.CONFLICT,
        ErrorCodes.CONFLICT,
        'You cannot delete your own account.',
      );
    }
    await this.assertNotLastSuperAdmin(before);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          status: 'DISABLED',
          username: `deleted-${id.slice(0, 8)}-${Date.now().toString(36)}`,
          phoneE164: null,
          email: null,
          nationalIdEnc: null,
          nationalIdHmac: null,
        },
      });
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: 'user.delete',
          entity: 'user',
          entityId: id,
          ip: actor.ip,
          diff: { username: before.username, role: before.role },
        },
        tx,
      );
    });
    await this.sessions.revokeAllForUser(id);
    return { deleted: true };
  }

  async revokeSessions(id: string, actor: Actor): Promise<{ revoked: number }> {
    await this.getOrThrow(id);
    const revoked = await this.sessions.revokeAllForUser(
      id,
      id === actor.auth.userId ? actor.auth.sessionId : undefined,
    );
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'user.revoke_sessions',
      entity: 'user',
      entityId: id,
      diff: { revoked },
      ip: actor.ip,
    });
    return { revoked };
  }

  async bulkTags(
    input: { userIds: string[]; tagIds: string[]; action: 'add' | 'remove' },
    actor: Actor,
  ): Promise<{ affected: number }> {
    await this.assertTagsExist(input.tagIds);
    const userIds = [...new Set(input.userIds)];
    const existing = await this.prisma.user.findMany({
      where: { id: { in: userIds }, deletedAt: null },
      select: { id: true },
    });
    const ids = existing.map((u) => u.id);
    const affected = await this.prisma.$transaction(async (tx) => {
      let n = 0;
      if (input.action === 'add') {
        const r = await tx.userTag.createMany({
          data: ids.flatMap((userId) => input.tagIds.map((tagId) => ({ userId, tagId }))),
          skipDuplicates: true,
        });
        n = r.count;
      } else {
        const r = await tx.userTag.deleteMany({
          where: { userId: { in: ids }, tagId: { in: input.tagIds } },
        });
        n = r.count;
      }
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: input.action === 'add' ? 'user.bulk_tag_add' : 'user.bulk_tag_remove',
          entity: 'user',
          diff: { userIds: ids, tagIds: input.tagIds, affected: n },
          ip: actor.ip,
        },
        tx,
      );
      return n;
    });
    return { affected };
  }
}

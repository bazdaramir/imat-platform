import { HttpStatus, Injectable } from '@nestjs/common';
import { ErrorCodes, type PlanInput, type UniversityInput } from '@imat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { apiError } from '../common/http';

const iso = (d: Date | null) => d?.toISOString() ?? null;

/** Registration plans (price in EUR + tags granted on approval) and the university list. */
@Injectable()
export class RegistrationCatalogService {
  constructor(private readonly prisma: PrismaService) {}

  private planDto(p: {
    id: string;
    title: string;
    description: string | null;
    priceEur: unknown;
    active: boolean;
    salesStart: Date | null;
    salesEnd: Date | null;
    grantsTagIds: string[];
    sortOrder: number;
    _count?: { orders: number };
  }) {
    return {
      id: p.id,
      title: p.title,
      description: p.description,
      priceEur: Number(p.priceEur),
      active: p.active,
      salesStart: iso(p.salesStart),
      salesEnd: iso(p.salesEnd),
      grantsTagIds: p.grantsTagIds,
      sortOrder: p.sortOrder,
      orders: p._count?.orders ?? 0,
    };
  }

  private async checkTags(ids: string[]) {
    if (!ids.length) return;
    const n = await this.prisma.tag.count({ where: { id: { in: ids } } });
    if (n !== new Set(ids).size)
      throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, 'Unknown tag.', {
        issues: [{ path: 'grantsTagIds', message: 'Unknown tag.' }],
      });
  }

  async listPlans() {
    const rows = await this.prisma.registrationPlan.findMany({
      orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
      include: { _count: { select: { orders: true } } },
    });
    return rows.map((r) => this.planDto(r));
  }
  async createPlan(b: PlanInput) {
    await this.checkTags(b.grantsTagIds);
    return this.planDto(
      await this.prisma.registrationPlan.create({
        data: {
          ...b,
          description: b.description ?? null,
          salesStart: b.salesStart ?? null,
          salesEnd: b.salesEnd ?? null,
        },
      }),
    );
  }
  async updatePlan(id: string, b: PlanInput) {
    await this.checkTags(b.grantsTagIds);
    const ok = await this.prisma.registrationPlan.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!ok) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Plan not found.');
    return this.planDto(
      await this.prisma.registrationPlan.update({
        where: { id },
        data: {
          ...b,
          description: b.description ?? null,
          salesStart: b.salesStart ?? null,
          salesEnd: b.salesEnd ?? null,
        },
      }),
    );
  }
  /** A plan that has orders is kept (history) and switched off instead. */
  async deletePlan(id: string) {
    const n = await this.prisma.order.count({ where: { planId: id } });
    if (n > 0) {
      await this.prisma.registrationPlan.update({ where: { id }, data: { active: false } });
      return { deleted: false, deactivated: true };
    }
    await this.prisma.registrationPlan.delete({ where: { id } });
    return { deleted: true, deactivated: false };
  }

  async listUniversities() {
    const rows = await this.prisma.university.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { users: true } } },
    });
    return rows.map((u) => ({
      id: u.id,
      name: u.name,
      country: u.country,
      city: u.city,
      active: u.active,
      sortOrder: u.sortOrder,
      users: u._count.users,
    }));
  }
  async createUniversity(b: UniversityInput) {
    const u = await this.prisma.university.create({
      data: { ...b, country: b.country ?? null, city: b.city ?? null },
    });
    return {
      id: u.id,
      name: u.name,
      country: u.country,
      city: u.city,
      active: u.active,
      sortOrder: u.sortOrder,
      users: 0,
    };
  }
  async updateUniversity(id: string, b: UniversityInput) {
    const ok = await this.prisma.university.findUnique({ where: { id }, select: { id: true } });
    if (!ok) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'University not found.');
    const u = await this.prisma.university.update({
      where: { id },
      data: { ...b, country: b.country ?? null, city: b.city ?? null },
    });
    return {
      id: u.id,
      name: u.name,
      country: u.country,
      city: u.city,
      active: u.active,
      sortOrder: u.sortOrder,
    };
  }
  async deleteUniversity(id: string) {
    const n = await this.prisma.user.count({ where: { universityId: id } });
    if (n > 0) {
      await this.prisma.university.update({ where: { id }, data: { active: false } });
      return { deleted: false, deactivated: true };
    }
    await this.prisma.university.delete({ where: { id } });
    return { deleted: true, deactivated: false };
  }
}

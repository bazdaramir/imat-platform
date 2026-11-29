import { Injectable } from '@nestjs/common';
import { DEFAULT_RESULTS_RULES, resultsRulesSchema, type ResultsRules } from '@imat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../common/http';

const KEY = 'results.rules';

/** The admin-editable report-card rules (negative ratio, status limits), stored in the settings table. */
@Injectable()
export class ResultsRulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<ResultsRules> {
    const row = await this.prisma.setting.findUnique({ where: { key: KEY } });
    const parsed = resultsRulesSchema.safeParse({
      ...DEFAULT_RESULTS_RULES,
      ...((row?.value as object | undefined) ?? {}),
    });
    return parsed.success ? parsed.data : DEFAULT_RESULTS_RULES;
  }

  async put(next: ResultsRules, actor: AuthContext, ip: string): Promise<ResultsRules> {
    const before = await this.get();
    await this.prisma.setting.upsert({
      where: { key: KEY },
      create: { key: KEY, value: next },
      update: { value: next },
    });
    await this.audit.log({
      actorId: actor.userId,
      action: 'settings.results_rules',
      entity: 'settings',
      entityId: KEY,
      diff: { before, after: next },
      ip,
    });
    return next;
  }
}

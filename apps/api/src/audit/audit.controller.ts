import { Controller, Get, Query } from '@nestjs/common';
import { auditQuerySchema } from '@imat/shared';
import { Roles } from '../common/decorators';
import { zod } from '../common/zod.pipe';
import { AuditService } from './audit.service';

@Controller('admin/audit')
@Roles('SUPER_ADMIN')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(@Query(zod(auditQuerySchema)) q: ReturnType<typeof auditQuerySchema.parse>) {
    return this.audit.list(q);
  }

  @Get('entities')
  entities() {
    return this.audit.entities();
  }
}

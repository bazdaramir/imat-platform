import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import {
  availabilityQuerySchema,
  ErrorCodes,
  manualRateSchema,
  planSchema,
  proofSchema,
  registrationSettingsSchema,
  rejectSchema,
  universitySchema,
  type PlanInput,
  type ProofInput,
  type UniversityInput,
} from '@imat/shared';
import { AllowPendingPayment, CurrentAuth, Public, Roles } from '../common/decorators';
import { apiError, AppRequest, AuthContext, clientIp } from '../common/http';
import { zod } from '../common/zod.pipe';
import { RateLimitService } from '../common/rate-limit.service';
import { CaptchaService } from '../captcha/captcha.service';
import { RatesService } from '../rates/rates.service';
import { RegistrationService } from './registration.service';
import { RegistrationCatalogService } from './catalog.service';
import { RegistrationSettingsService } from './settings.service';

/** Public sign-up (no session). Everything here is rate limited by IP. */
@Controller('public')
@Public()
export class PublicRegistrationController {
  constructor(
    private readonly reg: RegistrationService,
    private readonly captcha: CaptchaService,
    private readonly limiter: RateLimitService,
  ) {}

  private async limit(req: AppRequest, key: string, max: number) {
    const r = await this.limiter.hit(`${key}:${clientIp(req)}`, max, 60);
    if (!r.allowed)
      throw apiError(
        HttpStatus.TOO_MANY_REQUESTS,
        ErrorCodes.RATE_LIMITED,
        'Too many requests. Please slow down.',
        {
          retryAfterSec: r.retryAfterSec,
        },
      );
  }

  @Get('registration')
  async info(@Req() req: AppRequest) {
    await this.limit(req, 'regInfo', 60);
    return this.reg.publicInfo();
  }

  @Get('captcha')
  async challenge(@Req() req: AppRequest) {
    await this.limit(req, 'captcha', 30);
    return this.captcha.create();
  }

  /** Live "is it taken?" checks while the form is being filled in. */
  @Get('availability')
  async availability(
    @Req() req: AppRequest,
    @Query(zod(availabilityQuerySchema)) q: z.infer<typeof availabilityQuerySchema>,
  ) {
    await this.limit(req, 'regAvail', 60);
    if (q.field !== 'username') {
      // Phone and national-ID checks reveal who is registered: much tighter, and capped per day, so they cannot be used to enumerate.
      await this.limit(req, 'regAvailSensitive', 20);
      const day = await this.limiter.hit(`regAvailDay:${clientIp(req)}`, 200, 86400);
      if (!day.allowed)
        throw apiError(
          HttpStatus.TOO_MANY_REQUESTS,
          ErrorCodes.RATE_LIMITED,
          'Too many checks today. Please try again tomorrow or just submit the form.',
          { retryAfterSec: day.retryAfterSec },
        );
    }
    return this.reg.availability(q.field, q.value, q.nationalIdType);
  }

  @Post('register')
  @HttpCode(201)
  register(@Req() req: AppRequest, @Body() body: unknown) {
    return this.reg.register(body, clientIp(req));
  }
}

/** The signed-in payer (status PENDING_PAYMENT, or an active candidate looking back). */
@Controller('me/registration')
@Roles('CANDIDATE')
@AllowPendingPayment()
export class MyRegistrationController {
  constructor(private readonly reg: RegistrationService) {}

  @Get()
  order(@CurrentAuth() auth: AuthContext) {
    return this.reg.myOrder(auth.userId);
  }

  @Post('requote')
  @HttpCode(200)
  requote(@CurrentAuth() auth: AuthContext) {
    return this.reg.requote(auth.userId);
  }

  /** Receipt screenshot (image only, ≤ 5 MB, re-encoded server-side, EXIF stripped). */
  @Post('receipt')
  async receipt(@Req() req: AppRequest, @CurrentAuth() auth: AuthContext) {
    if (!req.isMultipart())
      throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, 'Expected a multipart upload.');
    const part = await req.file({ limits: { fileSize: 5 * 1024 * 1024 } });
    if (!part) throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, 'No file uploaded.');
    const buf = await part.toBuffer();
    if (part.file.truncated)
      throw apiError(
        HttpStatus.PAYLOAD_TOO_LARGE,
        ErrorCodes.VALIDATION,
        'The receipt must be 5 MB or smaller.',
      );
    return this.reg.uploadReceipt(auth, buf, clientIp(req));
  }

  @Post('proof')
  @HttpCode(200)
  proof(@CurrentAuth() auth: AuthContext, @Body(zod(proofSchema)) body: ProofInput) {
    return this.reg.submitProof(auth.userId, body);
  }
}

const uiSettingsSchema = z.object({ easterEggsEnabled: z.boolean() });

/** Payments queue, plans, universities, rates and legal texts — Super Admin only. */
@Controller('admin')
@Roles('SUPER_ADMIN')
export class RegistrationAdminController {
  constructor(
    private readonly reg: RegistrationService,
    private readonly catalog: RegistrationCatalogService,
    private readonly rates: RatesService,
    private readonly settings: RegistrationSettingsService,
    private readonly prisma: PrismaService,
  ) {}

  // payments
  @Get('payments')
  payments(
    @Query(
      zod(
        z.object({
          status: z.enum(['QUOTED', 'SUBMITTED', 'APPROVED', 'REJECTED', 'EXPIRED']).optional(),
          q: z.string().trim().max(60).optional(),
          page: z.coerce.number().int().min(1).default(1),
          pageSize: z.coerce.number().int().min(1).max(100).default(30),
        }),
      ),
    )
    q: {
      status?: string;
      q?: string;
      page: number;
      pageSize: number;
    },
  ) {
    return this.reg.listPayments(q);
  }

  @Get('payments/:id')
  payment(@Param('id', ParseUUIDPipe) id: string) {
    return this.reg.paymentDetail(id);
  }

  @Post('payments/:id/approve')
  @HttpCode(200)
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.reg.approve(id, { userId: auth.userId, ip: clientIp(req) });
  }

  @Post('payments/:id/reject')
  @HttpCode(200)
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(rejectSchema)) body: { reason: string },
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.reg.reject(id, body.reason, { userId: auth.userId, ip: clientIp(req) });
  }

  // plans & universities
  @Get('plans')
  plans() {
    return this.catalog.listPlans();
  }
  @Post('plans')
  createPlan(@Body(zod(planSchema)) b: PlanInput) {
    return this.catalog.createPlan(b);
  }
  @Put('plans/:id')
  updatePlan(@Param('id', ParseUUIDPipe) id: string, @Body(zod(planSchema)) b: PlanInput) {
    return this.catalog.updatePlan(id, b);
  }
  @Delete('plans/:id')
  @HttpCode(200)
  deletePlan(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.deletePlan(id);
  }

  @Get('universities')
  universities() {
    return this.catalog.listUniversities();
  }
  @Post('universities')
  createUniversity(@Body(zod(universitySchema)) b: UniversityInput) {
    return this.catalog.createUniversity(b);
  }
  @Put('universities/:id')
  updateUniversity(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(universitySchema)) b: UniversityInput,
  ) {
    return this.catalog.updateUniversity(id, b);
  }
  @Delete('universities/:id')
  @HttpCode(200)
  deleteUniversity(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.deleteUniversity(id);
  }

  // rates
  @Get('rates')
  rateStatus() {
    return this.rates.status();
  }
  @Post('rates/manual')
  @HttpCode(200)
  manualRate(
    @Body(zod(manualRateSchema)) b: { rateIrr: number },
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.rates.setManual(b.rateIrr, { userId: auth.userId, ip: clientIp(req) });
  }
  @Post('rates/pin')
  @HttpCode(200)
  pinRate(
    @Body(zod(z.object({ pinned: z.boolean() }))) b: { pinned: boolean },
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.rates.setPinned(b.pinned, { userId: auth.userId, ip: clientIp(req) });
  }
  /** Pull the automatic rate now (admin button). */
  @Post('rates/refresh')
  @HttpCode(200)
  async refresh() {
    await this.rates.refresh();
    return this.rates.status();
  }

  // settings
  @Get('settings/registration')
  getSettings() {
    return this.settings.get();
  }
  @Put('settings/registration')
  putSettings(
    @Body(zod(registrationSettingsSchema)) b: z.infer<typeof registrationSettingsSchema>,
  ) {
    return this.settings.put(b);
  }

  // UI switches (shown to everyone through /public/config)
  @Get('settings/ui')
  async getUi() {
    const row = await this.prisma.setting.findUnique({ where: { key: 'ui.easter_eggs_enabled' } });
    return {
      easterEggsEnabled: (row?.value as { enabled?: boolean } | undefined)?.enabled !== false,
    };
  }
  @Put('settings/ui')
  async putUi(@Body(zod(uiSettingsSchema)) b: z.infer<typeof uiSettingsSchema>) {
    await this.prisma.setting.upsert({
      where: { key: 'ui.easter_eggs_enabled' },
      create: { key: 'ui.easter_eggs_enabled', value: { enabled: b.easterEggsEnabled } },
      update: { value: { enabled: b.easterEggsEnabled } },
    });
    return b;
  }

  // national id
  @Post('users/:id/national-id')
  @HttpCode(200)
  reveal(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.reg.revealNationalId(id, { userId: auth.userId, ip: clientIp(req) });
  }
}

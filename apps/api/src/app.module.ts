import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule } from './config/config.module';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { StorageModule } from './storage/storage.service';
import { QueueModule } from './queue/queue.module';
import { AuditService } from './audit/audit.service';
import { AuditController } from './audit/audit.controller';
import { PasswordService } from './auth/password.service';
import { SessionService } from './auth/session.service';
import { AuthService } from './auth/auth.service';
import { MfaService } from './auth/mfa.service';
import { SecurityAlertService } from './security/security-alert.service';
import { VirusScanService } from './security/virus-scan.service';
import { SiteService } from './site/site.service';
import { ResultsRulesService } from './results/rules.service';
import { RecalculateService } from './results/recalculate.service';
import { ReportsService } from './reports/reports.service';
import { MyReportsController, ReportsAdminController } from './reports/reports.controller';
import { PublicSiteController, SiteAdminController } from './site/site.controller';
import { AuthController } from './auth/auth.controller';
import { RateLimitService } from './common/rate-limit.service';
import { AuthGuard, CsrfGuard, GenericRateLimitGuard, RolesGuard } from './common/guards';
import { PhoneStripInterceptor } from './common/phone-strip.interceptor';
import { UsersService } from './users/users.service';
import { DashboardController, UsersController } from './users/users.controller';
import { TagsService } from './tags/tags.service';
import { TagsController } from './tags/tags.controller';
import { ImportsService } from './imports/imports.service';
import { ImportsProcessor } from './imports/imports.processor';
import { ImportsController } from './imports/imports.controller';
import { HealthController, PublicController } from './health/health.controller';
import { MeController } from './me/me.controller';
import { MediaService } from './media/media.service';
import { MediaAdminController, MediaController } from './media/media.controller';
import { CatalogController, CatalogService } from './questions/catalog.controller';
import { TopicsController, TopicsService } from './questions/topics.service';
import { VideosAdminController, VideosPlayController } from './videos/videos.controller';
import { VideosService } from './videos/videos.service';
import { VideoTranscoder } from './videos/video.transcoder';
import { VideoProcessor } from './videos/video.processor';
import { QuestionsService } from './questions/questions.service';
import { QuestionsController } from './questions/questions.controller';
import { ExamsService } from './exams/exams.service';
import { CandidateExamsService } from './exams/candidate-exams.service';
import { ExamsController } from './exams/exams.controller';
import { LifecycleProcessor } from './exams/lifecycle.processor';
import { AttemptsService } from './attempts/attempts.service';
import { AttemptsController } from './attempts/attempts.controller';
import { AttemptsProcessor } from './attempts/attempts.processor';
import { ResultsService } from './results/results.service';
import { ResultsAdminController } from './results/results.controller';
import { ExportsService } from './exports/exports.service';
import { ExportsProcessor } from './exports/exports.processor';
import { PdfService } from './exports/pdf.service';
import { CryptoService } from './common/crypto.service';
import { CaptchaService } from './captcha/captcha.service';
import { RegistrationSettingsService } from './registration/settings.service';
import { RegistrationService } from './registration/registration.service';
import { RegistrationCatalogService } from './registration/catalog.service';
import {
  MyRegistrationController,
  PublicRegistrationController,
  RegistrationAdminController,
} from './registration/registration.controller';
import { RatesService } from './rates/rates.service';
import { RatesProcessor } from './rates/rates.processor';
import { SyncIngestService } from './sync/sync-ingest.service';
import { SyncStateService } from './sync/sync-state.service';
import { SyncService } from './sync/sync.service';
import { SyncAdminController, SyncInternalController } from './sync/sync.controller';
import { SyncProcessor } from './sync/sync.processor';

/**
 * Single modular monolith (no microservices). Guard order matters:
 * CSRF → Auth (session + forced password change) → Roles (RBAC) → generic rate limit.
 */
@Module({
  imports: [ConfigModule, PrismaModule, RedisModule, StorageModule, QueueModule],
  controllers: [
    HealthController,
    PublicController,
    PublicSiteController,
    SiteAdminController,
    MyReportsController,
    ReportsAdminController,
    AuthController,
    UsersController,
    DashboardController,
    TagsController,
    ImportsController,
    AuditController,
    MeController,
    MediaAdminController,
    MediaController,
    CatalogController,
    TopicsController,
    VideosAdminController,
    VideosPlayController,
    QuestionsController,
    ExamsController,
    AttemptsController,
    ResultsAdminController,
    PublicRegistrationController,
    MyRegistrationController,
    RegistrationAdminController,
    SyncInternalController,
    SyncAdminController,
  ],
  providers: [
    AuditService,
    PasswordService,
    SessionService,
    MfaService,
    SecurityAlertService,
    VirusScanService,
    SiteService,
    ResultsRulesService,
    RecalculateService,
    ReportsService,
    AuthService,
    RateLimitService,
    UsersService,
    TagsService,
    ImportsService,
    ImportsProcessor,
    MediaService,
    CatalogService,
    TopicsService,
    VideosService,
    VideoTranscoder,
    VideoProcessor,
    QuestionsService,
    ExamsService,
    CandidateExamsService,
    LifecycleProcessor,
    AttemptsService,
    AttemptsProcessor,
    ResultsService,
    ExportsService,
    ExportsProcessor,
    PdfService,
    CryptoService,
    CaptchaService,
    RegistrationSettingsService,
    RegistrationService,
    RegistrationCatalogService,
    RatesService,
    RatesProcessor,
    SyncIngestService,
    SyncStateService,
    SyncService,
    SyncProcessor,
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: GenericRateLimitGuard },
    { provide: APP_INTERCEPTOR, useClass: PhoneStripInterceptor },
  ],
})
export class AppModule {}

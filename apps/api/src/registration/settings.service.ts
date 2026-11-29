import { Injectable } from '@nestjs/common';
import { DEFAULT_ROUNDING_IRR, type RegistrationSettings } from '@imat/shared';
import { PrismaService } from '../prisma/prisma.service';

const KEY = 'registration';

export const DEFAULT_TERMS = `By creating an account you agree to use the exam platform fairly, to keep your login private and not to copy or share exam content.

Registration fees are paid once per plan and are not refundable once an exam has started. The exam team may deactivate an account that breaks these rules.`;

export const DEFAULT_PRIVACY = `We collect your name, phone number, national ID (or passport number), email (optional), chosen university, payment proof and exam results.

Why: to identify you, to confirm your payment, to run the exams, and — if video lessons are enabled — to show your national ID as a watermark on videos so leaked recordings can be traced.

Your national ID is stored encrypted and only a Super Admin can reveal it (each reveal is logged). Question designers never see it. We do not share your data with advertisers.`;

export const DEFAULT_SETTINGS: RegistrationSettings = {
  // Closed by default (client decision, Nov 2026): candidates contact the admin, who creates their accounts.
  enabled: false,
  cardNumber: '',
  holderName: '',
  iban: '',
  manualInstructions: '',
  terms: DEFAULT_TERMS,
  privacy: DEFAULT_PRIVACY,
  quoteMinutes: 30,
  roundingIrr: DEFAULT_ROUNDING_IRR,
  rateKind: 'SELL',
  pinManualRate: false,
};

/** Admin-editable registration, payment and legal settings (the `settings` table, key "registration"). */
@Injectable()
export class RegistrationSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<RegistrationSettings> {
    const row = await this.prisma.setting.findUnique({ where: { key: KEY } });
    return {
      ...DEFAULT_SETTINGS,
      ...((row?.value as Partial<RegistrationSettings> | undefined) ?? {}),
    };
  }

  async put(next: RegistrationSettings): Promise<RegistrationSettings> {
    await this.prisma.setting.upsert({
      where: { key: KEY },
      create: { key: KEY, value: next as object },
      update: { value: next as object },
    });
    return next;
  }

  async patch(p: Partial<RegistrationSettings>): Promise<RegistrationSettings> {
    return this.put({ ...(await this.get()), ...p });
  }
}

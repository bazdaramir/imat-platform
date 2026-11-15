import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';
import { normalizeDigits } from './digits';

/** Parses a phone (Persian digits allowed) into E.164. Default country IR; international numbers allowed. */
export function normalizePhone(input: string, defaultCountry: CountryCode = 'IR'): string | null {
  const cleaned = normalizeDigits(String(input ?? ''))
    .replace(/[\s\-().]/g, '')
    .trim();
  if (!cleaned) return null;
  const withPlus = cleaned.startsWith('00') ? `+${cleaned.slice(2)}` : cleaned;
  const parsed = parsePhoneNumberFromString(withPlus, defaultCountry);
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number;
}

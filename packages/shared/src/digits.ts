/**
 * Persian (U+06F0–U+06F9) and Arabic-Indic (U+0660–U+0669) digits → ASCII 0–9.
 * Used for usernames, phone numbers and numeric inputs. NEVER apply to passwords.
 */
const PERSIAN_ZERO = 0x06f0;
const ARABIC_INDIC_ZERO = 0x0660;

export const NON_LATIN_DIGIT_RE = /[۰-۹٠-٩]/;

export function normalizeDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    const code = ch.charCodeAt(0);
    if (code >= PERSIAN_ZERO && code <= PERSIAN_ZERO + 9) {
      out += String.fromCharCode(48 + code - PERSIAN_ZERO);
    } else if (code >= ARABIC_INDIC_ZERO && code <= ARABIC_INDIC_ZERO + 9) {
      out += String.fromCharCode(48 + code - ARABIC_INDIC_ZERO);
    } else {
      out += ch;
    }
  }
  return out;
}

export function containsNonLatinDigits(input: string): boolean {
  return NON_LATIN_DIGIT_RE.test(input);
}

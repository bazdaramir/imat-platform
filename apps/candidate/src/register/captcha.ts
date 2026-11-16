export interface Challenge {
  algorithm: 'SHA-256';
  challenge: string;
  salt: string;
  maxnumber: number;
  signature: string;
}

const hex = (b: ArrayBuffer) =>
  [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/**
 * Solves the self-hosted proof-of-work challenge in the browser (no third-party captcha, §2.2):
 * find `n` with sha256(salt + n) == challenge. Runs in batches so the page stays responsive.
 * Returns the base64 payload the server verifies.
 */
export async function solveChallenge(
  ch: Challenge,
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const enc = new TextEncoder();
  const BATCH = 500;
  for (let start = 0; start <= ch.maxnumber; start += BATCH) {
    const end = Math.min(ch.maxnumber, start + BATCH - 1);
    const hashes = await Promise.all(
      Array.from({ length: end - start + 1 }, (_, i) =>
        crypto.subtle.digest('SHA-256', enc.encode(`${ch.salt}${start + i}`)).then(hex),
      ),
    );
    const k = hashes.indexOf(ch.challenge);
    if (k >= 0) return btoa(JSON.stringify({ ...ch, number: start + k }));
    onProgress?.(end / ch.maxnumber);
  }
  throw new Error('The anti-bot check could not be solved. Please reload the page.');
}

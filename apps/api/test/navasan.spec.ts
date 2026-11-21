import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { latinNumber, NavasanProvider } from '../src/rates/rates.service';
import { loadEnv } from '../src/config/env';

const RAW = readFileSync(join(process.cwd(), 'test/fixtures/navasan-response.txt'), 'utf8');
const cfg = loadEnv({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://x',
} as NodeJS.ProcessEnv);

describe('Navasan live rate', () => {
  const p = new NavasanProvider(cfg);

  it('reads the free-market euro price (Toman) from the real feed answer and returns Rial', () => {
    // The captured answer says: euro 296,480 Toman.
    expect(p.parse(RAW)).toBe(2_964_800);
    expect(p.parse(RAW, 'usd')).toBe(2_702_000);
    expect(p.parse(RAW, 'eur_hav')).toBe(3_024_300);
  });

  it('converts Persian digits and separators', () => {
    expect(latinNumber('۲۹۶,۴۸۰')).toBe(296_480);
    expect(latinNumber('12 345')).toBe(12_345);
    expect(latinNumber('abc')).toBeNull();
  });

  it('refuses anything that is not a believable rate', () => {
    expect(() => p.parse('<html>blocked</html>')).toThrow();
    expect(() => p.parse('navasanret(\'"<table></table>"\')')).toThrow(/usable/);
    // Build a feed the way the real one is built: a JSON string inside a single-quoted JavaScript literal.
    const feed = (v: string) => {
      const json = JSON.stringify(
        '<table><tr id="eur"><td class="val">' + v + '</td></tr></table>',
      );
      const js = json.split('\\').join('\\\\').split("'").join("\\'");
      return "navasanret('" + js + "')";
    };
    expect(p.parse(feed('۲۹۶,۴۸۰'))).toBe(2_964_800);
    expect(() => p.parse(feed('۹'))).toThrow(/usable/);
    expect(() => p.parse(feed('۹۹۹۹۹۹۹۹۹۹۹'))).toThrow(/usable/);
  });
});

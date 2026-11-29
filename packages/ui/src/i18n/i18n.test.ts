import { describe, expect, it } from 'vitest';
import en from './en.json';
import fa from './fa.json';
import { t } from './index';

describe('t()', () => {
  it('interpolates variables', () => {
    expect(t('users.selected', { count: 3 })).toBe('3 selected');
    expect(t('common.pageOf', { page: 2, pages: 9 })).toBe('Page 2 of 9');
  });

  it('dictionary contains no Persian/Arabic digits or RTL letters', () => {
    for (const v of Object.values(en)) {
      expect(v).not.toMatch(/[؀-ۿ]/);
    }
  });
});

describe('Persian dictionary', () => {
  it('translates only keys that exist in English and keeps every placeholder', () => {
    for (const [key, value] of Object.entries(fa)) {
      const source = (en as Record<string, string>)[key];
      expect(source, key).toBeDefined();
      const vars = (s: string) => [...s.matchAll(/{(w+)}/g)].map((m) => m[1]).sort();
      expect(vars(value), key).toEqual(vars(source!));
    }
  });
});

import { describe, expect, it } from 'vitest';
import en from './en.json';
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

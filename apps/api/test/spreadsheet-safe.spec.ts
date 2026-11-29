import { describe, expect, it } from 'vitest';
import { safeCell } from '../src/exports/exports.service';

describe('spreadsheet formula injection (names chosen by candidates end up in staff Excel files)', () => {
  it('prefixes anything a spreadsheet would read as a formula', () => {
    expect(safeCell('=HYPERLINK("http://evil.example","click")')).toBe(
      `'=HYPERLINK("http://evil.example","click")`,
    );
    expect(safeCell('+1+1')).toBe("'+1+1");
    expect(safeCell('-2+3')).toBe("'-2+3");
    expect(safeCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(safeCell('\t=1')).toBe("'\t=1");
    expect(safeCell('\r=1')).toBe("'\r=1");
  });
  it('leaves ordinary names (also Persian) alone', () => {
    expect(safeCell('Sara')).toBe('Sara');
    expect(safeCell('مانی احمدی')).toBe('مانی احمدی');
    expect(safeCell("O'Brien")).toBe("O'Brien");
    expect(safeCell('')).toBe('');
  });
});

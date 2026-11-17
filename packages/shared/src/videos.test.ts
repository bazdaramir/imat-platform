import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WATERMARK_TEMPLATE,
  maskForWatermark,
  renderWatermark,
  watermarkTemplateSchema,
} from './videos';

describe('video watermark', () => {
  const v = { fullName: 'Sara Ahmadi', nationalId: '0012345678', username: 'sara.ahmadi' };
  it('renders the default template with the full national ID', () => {
    expect(renderWatermark(DEFAULT_WATERMARK_TEMPLATE, { ...v, mask: 'FULL' })).toBe(
      'Sara Ahmadi · 0012345678 · sara.ahmadi',
    );
  });
  it('masks all but the last 4 digits when asked', () => {
    expect(maskForWatermark('0012345678', 'LAST4')).toBe('••••••5678');
    expect(renderWatermark('{national_id}', { ...v, mask: 'LAST4' })).toBe('••••••5678');
  });
  it('shows a dash when there is no national ID and ignores unknown placeholders at render time', () => {
    expect(
      renderWatermark('{full_name} {national_id}', { ...v, nationalId: null, mask: 'FULL' }),
    ).toBe('Sara Ahmadi –');
  });
  it('only accepts known placeholders', () => {
    expect(watermarkTemplateSchema.safeParse('{full_name} {username}').success).toBe(true);
    expect(watermarkTemplateSchema.safeParse('{full_name} {phone}').success).toBe(false);
  });
});

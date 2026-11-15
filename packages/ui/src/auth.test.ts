import { describe, expect, it } from 'vitest';
import { homePathForRole } from '@imat/shared';
import { safeNextPath } from './auth';

describe('post-login routing (one domain, two sections)', () => {
  it('sends each role to its own section', () => {
    expect(homePathForRole('CANDIDATE')).toBe('/');
    expect(homePathForRole('SUPER_ADMIN')).toBe('/admin/');
    expect(homePathForRole('QUESTION_DESIGNER', true)).toBe('/admin/change-password');
    expect(homePathForRole('CANDIDATE', true)).toBe('/change-password');
  });

  it('only accepts same-site paths as "next" (no open redirect)', () => {
    expect(safeNextPath('/admin/users')).toBe('/admin/users');
    expect(safeNextPath('/results')).toBe('/results');
    for (const bad of [
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      '',
      null,
    ]) {
      expect(safeNextPath(bad)).toBeNull();
    }
  });
});

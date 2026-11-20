import { describe, expect, it } from 'vitest';
import { spaRewrite } from '../src/static-sites';

describe('single-service routing', () => {
  it('screens of the candidate app and of the admin app get their index.html', () => {
    expect(spaRewrite('GET', '/login')).toBe('/index.html');
    expect(spaRewrite('GET', '/exams/123/room?x=1')).toBe('/index.html');
    expect(spaRewrite('GET', '/')).toBe('/index.html');
    expect(spaRewrite('GET', '/admin')).toBe('/admin/index.html');
    expect(spaRewrite('GET', '/admin/question-bank/new')).toBe('/admin/index.html');
    expect(spaRewrite('HEAD', '/results')).toBe('/index.html');
  });
  it('leaves files, the API, health checks and every write alone', () => {
    expect(spaRewrite('GET', '/assets/logo.png')).toBe('/assets/logo.png');
    expect(spaRewrite('GET', '/admin/assets/index-abc.js')).toBe('/admin/assets/index-abc.js');
    expect(spaRewrite('GET', '/api/v1/auth/me')).toBe('/api/v1/auth/me');
    expect(spaRewrite('GET', '/healthz')).toBe('/healthz');
    expect(spaRewrite('GET', '/metrics')).toBe('/metrics');
    expect(spaRewrite('POST', '/login')).toBe('/login');
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SITE_CONTENT } from '@imat/shared';
import { call, createUser, login, resetDb, startApp, TestCtx } from './helpers';

let ctx: TestCtx;
let admin: string;
beforeAll(async () => {
  ctx = await startApp();
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDb(ctx);
  await ctx.prisma.$executeRawUnsafe(`DELETE FROM "settings"`);
  await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
  admin = await login(ctx, 'boss', 'admin');
});

const site = async (lang = 'en') =>
  (await call(ctx, 'GET', `/api/v1/public/site?lang=${lang}`)).body;
const putContent = (content: object, cookie = admin) =>
  call(ctx, 'PUT', '/api/v1/admin/site/content/en', { cookie, body: { content } });
const putSettings = (contact: object, flags: object) =>
  call(ctx, 'PUT', '/api/v1/admin/site/settings', { cookie: admin, body: { contact, flags } });
const noContact = { telegramUrl: '', email: '', instagramUrl: '', telegramChannelUrl: '' };
const flags = { persianUi: true, showPrices: false }; // what a fresh installation has: Persian offered

describe('site content edited from the admin panel', () => {
  it('serves the defaults without a session: no fixed price, euro or Toman, abroad wording', async () => {
    const s = await site();
    expect(s.lang).toBe('en');
    expect(s.flags).toEqual(flags);
    const text = JSON.stringify(s.content);
    expect(text).not.toMatch(/€\s?30|Priced in euros/);
    // CR-03: no price, euro or Toman anywhere in the public texts, in either language
    expect(text + JSON.stringify(DEFAULT_SITE_CONTENT.fa)).not.toMatch(/€|toman|euro|تومان|یورو/i);
    expect(s.content.pricing.contactCta).toBe('Message us on Telegram');
    expect(s.content.hero.ctaLabel).toBe('Get an account');
    expect(s.contact.telegramUrl).toBe('https://t.me/examabadsupport');
    expect(s.content.howItWorks.steps[1].text).toMatch(/we create your account/);
    expect(s.content.messages.loginHelp).toContain('@examabadsupport');
    expect(s.content.pricing.includes.join(' ')).toMatch(/video analysis/i);
    expect(JSON.stringify(s.content.faq)).toMatch(/outside Iran/);
    expect(JSON.stringify(s.content.faq)).not.toMatch(/Italy or Turkey|receipt/i);
  });

  it('an admin edit shows up publicly and is audit-logged; others cannot edit', async () => {
    const content = structuredClone(DEFAULT_SITE_CONTENT.en);
    content.potato.tips = ['A brand new tip'];
    content.faq.items = [{ q: 'New question?', a: 'New answer.' }];
    expect((await putContent(content)).status).toBe(200);
    const s = await site();
    expect(s.content.potato.tips).toEqual(['A brand new tip']);
    expect(s.content.faq.items).toHaveLength(1);
    const audit = await ctx.prisma.auditLog.findFirst({
      where: { action: 'site.content_update' },
    });
    expect((audit!.diff as { sections: string[] }).sections.sort()).toEqual(['faq', 'potato']);

    await createUser(ctx, { username: 'des', role: 'QUESTION_DESIGNER' });
    const des = await login(ctx, 'des', 'admin');
    expect((await putContent(content, des)).status).toBe(403);
    await createUser(ctx, { username: 'cand1' });
    const cand = await login(ctx, 'cand1', 'candidate');
    expect((await putContent(content, cand)).status).toBe(403);
  });

  it('rejects a broken document and unsafe links', async () => {
    const content = structuredClone(DEFAULT_SITE_CONTENT.en) as Record<string, unknown>;
    delete content.hero;
    expect((await putContent(content)).status).toBe(400);
    for (const bad of ['javascript:alert(1)', 'http://t.me/x', 't.me/x']) {
      expect((await putSettings({ ...noContact, telegramUrl: bad }, flags)).status).toBe(400);
    }
    const ok = await putSettings(
      { ...noContact, telegramUrl: 'https://t.me/exam_abad_admin', email: 'team@example.com' },
      flags,
    );
    expect(ok.status).toBe(200);
    expect((await site()).contact.telegramUrl).toBe('https://t.me/exam_abad_admin');
  });

  it('accepts a bare Telegram username and stores the link', async () => {
    expect(
      (await putSettings({ ...noContact, telegramUrl: '@examabadsupport' }, flags)).status,
    ).toBe(200);
    expect((await site()).contact.telegramUrl).toBe('https://t.me/examabadsupport');
  });

  it('Persian is on in a fresh installation and is served only while the switch is on', async () => {
    const fa = await site('fa');
    expect(fa.lang).toBe('fa');
    expect(fa.content.hero.ctaLabel).toBe('دریافت حساب');
    await putSettings(noContact, { persianUi: false, showPrices: false });
    expect((await site('fa')).lang).toBe('en');
    await putSettings(noContact, flags);
  });

  it('public sign-up is closed by default', async () => {
    const info = await call(ctx, 'GET', '/api/v1/public/registration');
    expect(info.body.open).toBe(false);
  });
});

describe('university on the account', () => {
  it('an admin sets and clears a candidate university; unknown ids are refused', async () => {
    const u = await ctx.prisma.university.create({ data: { name: `Milan ${Date.now()}` } });
    const created = await call(ctx, 'POST', '/api/v1/admin/users', {
      cookie: admin,
      body: {
        firstName: 'A',
        lastName: 'B',
        username: 'uni.cand',
        role: 'CANDIDATE',
        phone: '09121234567',
        password: 'Gentle-Falcon-1',
        universityId: u.id,
      },
    });
    expect(created.status).toBe(201);
    expect(created.body.user.universityId).toBe(u.id);
    const url = `/api/v1/admin/users/${created.body.user.id}`;
    const cleared = await call(ctx, 'PATCH', url, { cookie: admin, body: { universityId: null } });
    expect(cleared.body.universityId).toBeNull();
    const bad = await call(ctx, 'PATCH', url, {
      cookie: admin,
      body: { universityId: '00000000-0000-7000-8000-000000000000' },
    });
    expect(bad.status).toBe(400);
  });
});

describe('public texts caching', () => {
  it('sends an ETag and answers 304 while nothing changed', async () => {
    const first = await call(ctx, 'GET', '/api/v1/public/site?lang=en');
    const etag = String(first.headers.etag);
    expect(etag).toMatch(/^".+"$/);
    expect(first.headers['cache-control']).toBe('no-cache');
    const again = await call(ctx, 'GET', '/api/v1/public/site?lang=en', {
      headers: { 'if-none-match': etag },
    });
    expect(again.status).toBe(304);
    expect(again.raw.length).toBe(0);
  });
});

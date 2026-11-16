import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { renderHtml, textDoc, type ContentDoc } from '@imat/content';
import { toTsQuery } from '../src/questions/questions.service';
import { call, createUser, login, multipart, resetDb, startApp, TestCtx } from './helpers';

let ctx: TestCtx;
let designer: string;
let candidate: string;
let subjectId: string;
let chemId: string;

async function png(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 30, g: 120, b: 200 } } })
    .png()
    .toBuffer();
}

async function uploadImage(cookie: string, buf: Buffer, name = 'diagram.png', type = 'image/png') {
  const mp = multipart(name, buf, type);
  return call(ctx, 'POST', '/api/v1/admin/media', {
    cookie,
    payload: mp.payload,
    headers: mp.headers,
  });
}

function physicsDoc(mediaId: string): ContentDoc {
  return {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Newton says ' },
          { type: 'mathInline', attrs: { latex: 'F = ma' } },
          { type: 'text', text: '. Given ' },
          { type: 'mathInline', attrs: { latex: 'f(x) = x^2 + 5x' } },
          { type: 'text', text: ', find the force. I am Mani.' },
        ],
      },
      { type: 'mathBlock', attrs: { latex: '\\ce{2H2 + O2 -> 2H2O}' } },
      { type: 'image', attrs: { mediaId, alt: 'Inclined plane', width: 400 } },
    ],
  };
}

const OPT_IDS = [
  '0190a000-0000-7000-8000-00000000000a',
  '0190a000-0000-7000-8000-00000000000b',
  '0190a000-0000-7000-8000-00000000000c',
  '0190a000-0000-7000-8000-00000000000d',
  '0190a000-0000-7000-8000-00000000000e',
  '0190a000-0000-7000-8000-00000000000f',
  '0190a000-0000-7000-8000-000000000010',
] as const;
const LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;

const opts = (prefix = '', n = 5) =>
  LABELS.slice(0, n).map((label, i) => ({
    id: OPT_IDS[i]!,
    body:
      i === 2
        ? {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'mathInline', attrs: { latex: '\\frac{1}{2}mv^2' } }],
              },
            ],
          }
        : textDoc(`${prefix}${label} answer`),
  }));

function input(over: Record<string, unknown> = {}) {
  return {
    subjectId,
    status: 'READY',
    difficulty: 3,
    tags: ['mechanics', 'Kinematics'],
    stem: textDoc('What is the derivative of x squared?'),
    options: opts(),
    correctOptionId: OPT_IDS[2],
    explanation: textDoc('Because d/dx x^2 = 2x.'),
    ...over,
  };
}

beforeAll(async () => {
  ctx = await startApp();
  await resetDb(ctx);
  await ctx.prisma.media.deleteMany();
  await createUser(ctx, { username: 'designer', role: 'QUESTION_DESIGNER' });
  await createUser(ctx, { username: 'cand1' });
  designer = await login(ctx, 'designer', 'admin');
  candidate = await login(ctx, 'cand1', 'candidate');
  const phys = await ctx.prisma.subject.upsert({
    where: { code: 'PHYS' },
    create: { code: 'PHYS', name: 'Physics' },
    update: {},
  });
  const chem = await ctx.prisma.subject.upsert({
    where: { code: 'CHEM' },
    create: { code: 'CHEM', name: 'Chemistry' },
    update: {},
  });
  subjectId = phys.id;
  chemId = chem.id;
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await ctx.prisma.$executeRawUnsafe(
    'TRUNCATE "question_tags", "question_versions", "questions", "source_exams" CASCADE',
  );
});

describe('media pipeline', () => {
  it('converts to WebP, fits inside 2000 px, dedupes by SHA-256, serves to staff only', async () => {
    const big = await png(3000, 1000);
    const r = await uploadImage(designer, big);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ mime: 'image/webp', width: 2000, height: 667 });
    const again = await uploadImage(designer, big, 'other-name.png');
    expect(again.body.id).toBe(r.body.id);

    const img = await call(ctx, 'GET', r.body.url, { cookie: designer });
    expect(img.status).toBe(200);
    expect(img.headers['content-type']).toBe('image/webp');
    expect((await sharp(img.raw).metadata()).format).toBe('webp');
    // A candidate without a signed in-exam link learns nothing: same 404 as a missing image.
    expect((await call(ctx, 'GET', r.body.url, { cookie: candidate })).status).toBe(404);
    expect((await call(ctx, 'GET', r.body.url)).status).toBe(401);
  });

  it('answers 400 (not 500) for a damaged image', async () => {
    const good = await png(40, 40);
    const broken = Buffer.from(good);
    broken.fill(0x41, 60, broken.length - 12); // keep the header, wreck the pixel data
    const r = await uploadImage(designer, broken);
    expect(r.status).toBe(400);
    expect(r.body.message).toMatch(/damaged|not a supported image/);
  });

  it('rejects non-images even with an image MIME type, and never serves non-image media', async () => {
    const fake = await uploadImage(
      designer,
      Buffer.from('<svg onload=alert(1)>'),
      'x.png',
      'image/png',
    );
    expect(fake.status).toBe(400);
    const svg = await uploadImage(
      designer,
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      'x.svg',
      'image/svg+xml',
    );
    expect(svg.status).toBe(400);
    const other = await ctx.prisma.media.create({
      data: { sha256: 'f'.repeat(64), mime: 'text/csv', bytes: 1, storageKey: 'imports/x.csv' },
    });
    expect((await call(ctx, 'GET', `/api/v1/media/${other.id}`, { cookie: designer })).status).toBe(
      404,
    );
  });
});

describe('question bank', () => {
  it('a physics/chemistry/math question with an image round-trips exactly (Stage 2 done-when)', async () => {
    const media = (await uploadImage(designer, await png(800, 600))).body;
    const stem = physicsDoc(media.id);
    const created = await call(ctx, 'POST', '/api/v1/admin/questions', {
      cookie: designer,
      body: input({
        stem,
        explanation: {
          type: 'doc',
          content: [{ type: 'image', attrs: { mediaId: media.id, alt: 'sol', width: null } }],
        },
      }),
    });
    expect(created.status).toBe(201);
    const q = created.body;
    expect(q.version).toBe(1);
    expect(q.hasImage).toBe(true);
    expect(q.hasExplanation).toBe(true);
    expect(q.tags).toEqual(['Kinematics', 'mechanics']);

    const got = (await call(ctx, 'GET', `/api/v1/admin/questions/${q.id}`, { cookie: designer }))
      .body;
    expect(got.currentVersion.stem).toEqual(stem);
    expect(got.currentVersion.options).toEqual(opts());
    expect(got.currentVersion.correctOptionId).toBe(OPT_IDS[2]);
    expect(got.createdBy).toEqual(expect.objectContaining({ username: 'designer' }));
    expect(JSON.stringify(got)).not.toMatch(/phone/i);

    const html = renderHtml(got.currentVersion.stem, { mediaUrl: (id) => `/api/v1/media/${id}` });
    expect(html).toContain('katex');
    expect(html).toContain(`/api/v1/media/${media.id}`);
    expect(html).not.toContain('math-error');
    expect(html).toContain('I am Mani.</p>');
  });

  it('neutralizes XSS payloads before storing', async () => {
    const r = await call(ctx, 'POST', '/api/v1/admin/questions', {
      cookie: designer,
      body: input({
        stem: {
          type: 'doc',
          content: [
            { type: 'html', html: '<script>alert(1)</script>' },
            {
              type: 'paragraph',
              attrs: { onclick: 'alert(1)' },
              content: [
                {
                  type: 'text',
                  text: '<img src=x onerror=alert(1)>',
                  marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
                },
                { type: 'mathInline', attrs: { latex: '\\href{javascript:alert(1)}{x}' } },
              ],
            },
            { type: 'image', attrs: { mediaId: 'javascript:alert(1)', onerror: 'alert(1)' } },
          ],
        },
      }),
    });
    expect(r.status).toBe(201);
    const stem = (
      await call(ctx, 'GET', `/api/v1/admin/questions/${r.body.id}`, { cookie: designer })
    ).body.currentVersion.stem;
    expect(stem).toEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: '<img src=x onerror=alert(1)>' },
            { type: 'mathInline', attrs: { latex: '\\href{javascript:alert(1)}{x}' } },
          ],
        },
      ],
    });
    const html = renderHtml(stem, { mediaUrl: (id) => id });
    expect(html).not.toMatch(/<img|<script|<a /i);
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('validates content, references and images', async () => {
    const emptyOpt = await call(ctx, 'POST', '/api/v1/admin/questions', {
      cookie: designer,
      body: input({
        options: opts().map((o, i) =>
          i === 3 ? { ...o, body: { type: 'doc', content: [{ type: 'paragraph' }] } } : o,
        ),
      }),
    });
    expect(emptyOpt.status).toBe(400);
    expect(emptyOpt.body.issues[0].path).toBe('options.3');

    const twoOpts = await call(ctx, 'POST', '/api/v1/admin/questions', {
      cookie: designer,
      body: input({ options: opts('', 2), correctOptionId: OPT_IDS[0] }),
    });
    expect(twoOpts.status).toBe(400);
    const eightOpts = await call(ctx, 'POST', '/api/v1/admin/questions', {
      cookie: designer,
      body: input({ options: [...opts('', 7), { body: textDoc('H') }] }),
    });
    expect(eightOpts.status).toBe(400);
    const noCorrect = await call(ctx, 'POST', '/api/v1/admin/questions', {
      cookie: designer,
      body: input({ correctOptionId: '0190a000-0000-7000-8000-0000000000ff' }),
    });
    expect(noCorrect.status).toBe(400);
    // 3 and 7 options are both fine, and new options get server-assigned ids.
    const three = await call(ctx, 'POST', '/api/v1/admin/questions', {
      cookie: designer,
      body: input({
        options: opts('', 3).map((o) => ({ body: o.body })),
        correctOptionId: undefined,
        correctIndex: 1,
      }),
    });
    expect(three.status).toBe(201);
    expect(three.body.currentVersion.options).toHaveLength(3);
    expect(three.body.currentVersion.correctOptionId).toBe(three.body.currentVersion.options[1].id);
    const seven = await call(ctx, 'POST', '/api/v1/admin/questions', {
      cookie: designer,
      body: input({ options: opts('', 7), correctOptionId: OPT_IDS[6] }),
    });
    expect(seven.status).toBe(201);
    const emptyStem = await call(ctx, 'POST', '/api/v1/admin/questions', {
      cookie: designer,
      body: input({ stem: { type: 'doc', content: [] } }),
    });
    expect(emptyStem.status).toBe(400);
    const badMedia = await call(ctx, 'POST', '/api/v1/admin/questions', {
      cookie: designer,
      body: input({
        stem: {
          type: 'doc',
          content: [
            { type: 'image', attrs: { mediaId: '00000000-0000-7000-8000-000000000000', alt: '' } },
          ],
        },
      }),
    });
    expect(badMedia.status).toBe(400);
    const badSubject = await call(ctx, 'POST', '/api/v1/admin/questions', {
      cookie: designer,
      body: input({ subjectId: '00000000-0000-7000-8000-000000000000' }),
    });
    expect(badSubject.status).toBe(400);
  });

  it('versions content changes; metadata changes do not create versions; old versions are immutable', async () => {
    const q = (
      await call(ctx, 'POST', '/api/v1/admin/questions', { cookie: designer, body: input() })
    ).body;

    const meta = await call(ctx, 'PUT', `/api/v1/admin/questions/${q.id}`, {
      cookie: designer,
      body: input({ status: 'DRAFT', tags: ['optics'], baseVersion: 1 }),
    });
    expect(meta.body.version).toBe(1);
    expect(meta.body.status).toBe('DRAFT');
    expect(meta.body.tags).toEqual(['optics']);

    const v2 = await call(ctx, 'PUT', `/api/v1/admin/questions/${q.id}`, {
      cookie: designer,
      body: input({ stem: textDoc('Edited stem.'), correctOptionId: OPT_IDS[0], baseVersion: 1 }),
    });
    expect(v2.body.version).toBe(2);
    expect(v2.body.versions.map((v: { version: number }) => v.version)).toEqual([2, 1]);

    const v1 = await call(ctx, 'GET', `/api/v1/admin/questions/${q.id}/versions/1`, {
      cookie: designer,
    });
    expect(v1.body.stem).toEqual(textDoc('What is the derivative of x squared?'));
    expect(v1.body.correctOptionId).toBe(OPT_IDS[2]);

    const stale = await call(ctx, 'PUT', `/api/v1/admin/questions/${q.id}`, {
      cookie: designer,
      body: input({ baseVersion: 1 }),
    });
    expect(stale.status).toBe(409);

    await expect(
      ctx.prisma.$executeRawUnsafe(
        `UPDATE "question_versions" SET "correct_option_id" = gen_random_uuid() WHERE "question_id" = '${q.id}'`,
      ),
    ).rejects.toThrow(/immutable/);

    const outbox = await ctx.prisma.syncOutbox.findMany({ where: { entity: 'question_versions' } });
    expect(
      outbox.filter((o) => (o.payload as { question_id: string }).question_id === q.id),
    ).toHaveLength(2);
  });

  it('searches and filters (text, subject, source exam, tag, status, image, explanation, date)', async () => {
    const media = (await uploadImage(designer, await png(100, 100))).body;
    const src = (
      await call(ctx, 'POST', '/api/v1/admin/source-exams', {
        cookie: designer,
        body: { name: 'IMAT', year: 2023 },
      })
    ).body;
    const a = (
      await call(ctx, 'POST', '/api/v1/admin/questions', {
        cookie: designer,
        body: input({ stem: physicsDoc(media.id), sourceExamId: src.id }),
      })
    ).body;
    const b = (
      await call(ctx, 'POST', '/api/v1/admin/questions', {
        cookie: designer,
        body: input({
          subjectId: chemId,
          stem: textDoc('Balance the reaction of sodium chloride.'),
          explanation: null,
          tags: ['stoichiometry'],
          status: 'DRAFT',
        }),
      })
    ).body;
    const ids = async (qs: string) =>
      (await call(ctx, 'GET', `/api/v1/admin/questions${qs}`, { cookie: designer })).body.items.map(
        (i: { id: string }) => i.id,
      );

    expect(await ids('?q=newton')).toEqual([a.id]);
    expect(await ids('?q=sodi chlo')).toEqual([b.id]); // prefix match, all words
    expect(await ids('?q=2H2')).toEqual([a.id]); // LaTeX source is searchable
    expect(await ids(`?subjectId=${chemId}`)).toEqual([b.id]);
    expect(await ids(`?sourceExamId=${src.id}`)).toEqual([a.id]);
    expect(await ids('?tag=STOICHIOMETRY')).toEqual([b.id]);
    expect(await ids('?status=DRAFT')).toEqual([b.id]);
    expect(await ids('?hasImage=true')).toEqual([a.id]);
    expect(await ids('?hasExplanation=false')).toEqual([b.id]);
    expect(await ids('?sort=createdAt&order=asc')).toEqual([a.id, b.id]);
    expect(await ids(`?from=${new Date(Date.now() + 60_000).toISOString()}`)).toEqual([]);
    expect(await ids('?q=%3C%3E')).toEqual([]);

    const tags = (await call(ctx, 'GET', '/api/v1/admin/questions/tags', { cookie: designer }))
      .body;
    expect(tags.map((t: { tag: string }) => t.tag)).toEqual(
      expect.arrayContaining(['stoichiometry', 'mechanics']),
    );

    await call(ctx, 'DELETE', `/api/v1/admin/questions/${b.id}`, { cookie: designer });
    expect(await ids('')).toEqual([a.id]);
    expect(
      (await call(ctx, 'GET', `/api/v1/admin/questions/${b.id}`, { cookie: designer })).status,
    ).toBe(404);
  });

  it('candidates cannot reach the bank; designers cannot manage subjects', async () => {
    for (const [m, u] of [
      ['GET', '/api/v1/admin/questions'],
      ['GET', '/api/v1/admin/questions/tags'],
      ['POST', '/api/v1/admin/questions'],
      ['GET', '/api/v1/admin/subjects'],
      ['GET', '/api/v1/admin/source-exams'],
      ['POST', '/api/v1/admin/media'],
    ] as const) {
      expect((await call(ctx, m, u, { cookie: candidate, body: {} })).status).toBe(403);
    }
    expect((await call(ctx, 'GET', '/api/v1/admin/subjects', { cookie: designer })).status).toBe(
      200,
    );
    expect(
      (
        await call(ctx, 'POST', '/api/v1/admin/subjects', {
          cookie: designer,
          body: { code: 'XX', name: 'X' },
        })
      ).status,
    ).toBe(403);
    expect((await call(ctx, 'GET', '/api/v1/admin/users', { cookie: designer })).status).toBe(403);
  });

  it('a subject created later is mirrored as a topic, so questions can use it (CR-01 schema)', async () => {
    const code = 'NEW' + Date.now().toString(36).toUpperCase();
    const subject = await ctx.prisma.subject.create({ data: { code, name: 'Created later' } });
    const topic = await ctx.prisma.topic.findUnique({ where: { id: subject.id } });
    expect(topic?.name).toBe('Created later');
    const r = await call(ctx, 'POST', '/api/v1/admin/questions', {
      cookie: designer,
      body: input({
        subjectId: subject.id,
        options: opts().map((o) => ({ body: o.body })),
        correctOptionId: undefined,
        correctIndex: 2,
      }),
    });
    expect(r.status).toBe(201);
    const row = await ctx.prisma.question.findUniqueOrThrow({ where: { id: r.body.id } });
    expect(row.topicId).toBe(subject.id);
  });

  it('toTsQuery only emits safe tokens', () => {
    expect(toTsQuery("newt law's")).toBe('newt:* & law:* & s:*');
    expect(toTsQuery("'); DROP TABLE x; --")).toBe('drop:* & table:* & x:*');
    expect(toTsQuery('<>&|!')).toBeNull();
  });
});

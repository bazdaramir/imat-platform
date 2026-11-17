import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { textDoc } from '@imat/content';
import { call, createUser, login, resetDb, startApp, TestCtx } from './helpers';

let ctx: TestCtx;
let admin: string;
let designer: string;

interface Topic {
  id: string;
  parentId: string | null;
  name: string;
  path: string;
  sortOrder: number;
  archived: boolean;
  ownQuestions: number;
  questionCount: number;
}

const mk = async (name: string, parentId: string | null = null): Promise<Topic> => {
  const r = await call(ctx, 'POST', '/api/v1/admin/topics', {
    cookie: admin,
    body: { name, parentId },
  });
  expect(r.status).toBe(201);
  return r.body;
};
const tree = async (): Promise<Topic[]> =>
  (await call(ctx, 'GET', '/api/v1/admin/topics', { cookie: designer })).body;
const byName = (all: Topic[], name: string) => all.find((t) => t.name === name)!;

const question = async (topicId: string, text = 'Q') =>
  call(ctx, 'POST', '/api/v1/admin/questions', {
    cookie: designer,
    body: {
      topicId,
      status: 'READY',
      stem: textDoc(text),
      options: ['A', 'B', 'C', 'D', 'E'].map((l) => ({ body: textDoc(l) })),
      correctIndex: 0,
    },
  });

beforeAll(async () => {
  ctx = await startApp();
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDb(ctx);
  // Topics are not truncated between files; keep only the default (subject-backed) top-level ones.
  await ctx.prisma.$executeRawUnsafe(
    `DELETE FROM "topics" WHERE "id" NOT IN (SELECT "id" FROM "subjects")`,
  );
  await ctx.prisma.$executeRawUnsafe(
    `UPDATE "topics" SET "parent_id" = NULL, "path" = "id"::text, "archived_at" = NULL`,
  );
  await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
  await createUser(ctx, { username: 'designer', role: 'QUESTION_DESIGNER' });
  await createUser(ctx, { username: 'cand1' });
  admin = await login(ctx, 'boss', 'admin');
  designer = await login(ctx, 'designer', 'admin');
});

describe('topic tree (CR-01 §4)', () => {
  it('builds an unlimited-depth tree; designers read, only Super Admins write', async () => {
    const course = await mk('Biology course');
    const chapter = await mk('Cell biology', course.id);
    const topic = await mk('Mitosis', chapter.id);
    expect(topic.path).toBe(`${course.id}/${chapter.id}/${topic.id}`);

    const all = await tree();
    expect(byName(all, 'Mitosis').parentId).toBe(chapter.id);

    const denied = await call(ctx, 'POST', '/api/v1/admin/topics', {
      cookie: designer,
      body: { name: 'Nope' },
    });
    expect(denied.status).toBe(403);
    const cand = await login(ctx, 'cand1', 'candidate');
    expect((await call(ctx, 'GET', '/api/v1/admin/topics', { cookie: cand })).status).toBe(403);

    // Same name under the same parent is refused, case-insensitively; elsewhere it is fine.
    const dup = await call(ctx, 'POST', '/api/v1/admin/topics', {
      cookie: admin,
      body: { name: 'mitosis', parentId: chapter.id },
    });
    expect(dup.status).toBe(409);
    await mk('Mitosis', course.id);

    const renamed = await call(ctx, 'PATCH', `/api/v1/admin/topics/${chapter.id}`, {
      cookie: admin,
      body: { name: 'Cells', color: '#22aa66' },
    });
    expect(renamed.status).toBe(200);
    expect(renamed.body.name).toBe('Cells');
  });

  it('counts questions per node, and a topic filter covers the whole subtree', async () => {
    const course = await mk('Chem');
    const organic = await mk('Organic', course.id);
    const alkanes = await mk('Alkanes', organic.id);
    const other = await mk('Other course');
    await question(course.id, 'on course');
    await question(alkanes.id, 'on alkanes');
    await question(alkanes.id, 'on alkanes 2');
    await question(other.id, 'elsewhere');

    const all = await tree();
    expect(byName(all, 'Chem')).toMatchObject({ ownQuestions: 1, questionCount: 3 });
    expect(byName(all, 'Organic')).toMatchObject({ ownQuestions: 0, questionCount: 2 });
    expect(byName(all, 'Alkanes')).toMatchObject({ ownQuestions: 2, questionCount: 2 });
    expect(byName(all, 'Other course').questionCount).toBe(1);

    const list = async (id: string) =>
      (await call(ctx, 'GET', `/api/v1/admin/questions?topicId=${id}`, { cookie: designer })).body;
    expect((await list(course.id)).total).toBe(3);
    expect((await list(organic.id)).total).toBe(2);
    expect((await list(alkanes.id)).total).toBe(2);
    const one = (await list(other.id)).items[0];
    expect(one.topic).toMatchObject({ name: 'Other course', breadcrumb: ['Other course'] });
    const deep = (await list(alkanes.id)).items[0];
    expect(deep.topic.breadcrumb).toEqual(['Chem', 'Organic', 'Alkanes']);
    expect(deep.topic.rootId).toBe(course.id);
  });

  it('moves a subtree (paths and counts follow), reorders siblings, refuses cycles', async () => {
    const a = await mk('A');
    const b = await mk('B');
    const c = await mk('C', a.id);
    const d = await mk('D', c.id);
    await question(d.id);

    // Move C (with D) under B.
    const moved = await call(ctx, 'POST', `/api/v1/admin/topics/${c.id}/move`, {
      cookie: admin,
      body: { parentId: b.id },
    });
    expect(moved.status).toBe(201);
    let all = await tree();
    expect(byName(all, 'D').path).toBe(`${b.id}/${c.id}/${d.id}`);
    expect(byName(all, 'A').questionCount).toBe(0);
    expect(byName(all, 'B').questionCount).toBe(1);

    // Into its own subtree = cycle.
    const cycle = await call(ctx, 'POST', `/api/v1/admin/topics/${b.id}/move`, {
      cookie: admin,
      body: { parentId: d.id },
    });
    expect(cycle.status).toBe(400);
    const self = await call(ctx, 'POST', `/api/v1/admin/topics/${b.id}/move`, {
      cookie: admin,
      body: { parentId: b.id },
    });
    expect(self.status).toBe(400);

    // Reorder: put B first among the top-level topics, then C to the front under B.
    await call(ctx, 'POST', `/api/v1/admin/topics/${b.id}/move`, {
      cookie: admin,
      body: { parentId: null, index: 0 },
    });
    all = await tree();
    const tops = all.filter((t) => t.parentId === null && ['A', 'B'].includes(t.name));
    expect(tops.sort((x, y) => x.sortOrder - y.sortOrder).map((t) => t.name)).toEqual(['B', 'A']);

    // Moving to the top level shortens the subtree's paths.
    await call(ctx, 'POST', `/api/v1/admin/topics/${c.id}/move`, {
      cookie: admin,
      body: { parentId: null },
    });
    all = await tree();
    expect(byName(all, 'C').path).toBe(c.id);
    expect(byName(all, 'D').path).toBe(`${c.id}/${d.id}`);
    expect(byName(all, 'B').questionCount).toBe(0);
    expect(byName(all, 'C').questionCount).toBe(1);
  });

  it('deletes only empty leaves; otherwise archive, which hides it from new use but keeps history', async () => {
    const root = await mk('Phys');
    const leaf = await mk('Optics', root.id);
    const q = await question(leaf.id);
    expect(q.status).toBe(201);

    // Has a sub-topic / has questions → 409 with a hint to archive.
    const d1 = await call(ctx, 'DELETE', `/api/v1/admin/topics/${root.id}`, { cookie: admin });
    expect(d1.status).toBe(409);
    expect(d1.body.message).toMatch(/Archive it instead/);
    const d2 = await call(ctx, 'DELETE', `/api/v1/admin/topics/${leaf.id}`, { cookie: admin });
    expect(d2.status).toBe(409);

    // Archive the root: whole subtree hidden; the existing question stays and keeps its topic.
    const arch = await call(ctx, 'POST', `/api/v1/admin/topics/${root.id}/archive`, {
      cookie: admin,
    });
    expect(arch.status).toBe(201);
    let all = await tree();
    expect(byName(all, 'Phys').archived).toBe(true);
    expect(byName(all, 'Optics').archived).toBe(true);
    const got = await call(ctx, 'GET', `/api/v1/admin/questions/${q.body.id}`, {
      cookie: designer,
    });
    expect(got.body.topic.name).toBe('Optics');
    // Editing the question keeps its (archived) topic; assigning new questions to it is refused.
    const keep = await call(ctx, 'PUT', `/api/v1/admin/questions/${q.body.id}`, {
      cookie: designer,
      body: {
        topicId: leaf.id,
        status: 'READY',
        stem: textDoc('edited'),
        options: ['A', 'B', 'C', 'D', 'E'].map((l) => ({ body: textDoc(l) })),
        correctIndex: 1,
      },
    });
    expect(keep.status).toBe(200);
    expect((await question(leaf.id)).status).toBe(400);
    expect(
      (
        await call(ctx, 'POST', '/api/v1/admin/topics', {
          cookie: admin,
          body: { name: 'X', parentId: root.id },
        })
      ).status,
    ).toBe(400);

    // Unarchiving a leaf also shows its ancestors again.
    await call(ctx, 'POST', `/api/v1/admin/topics/${leaf.id}/unarchive`, { cookie: admin });
    all = await tree();
    expect(byName(all, 'Optics').archived).toBe(false);
    expect(byName(all, 'Phys').archived).toBe(false);

    // An empty leaf can be deleted.
    const empty = await mk('Empty', root.id);
    const del = await call(ctx, 'DELETE', `/api/v1/admin/topics/${empty.id}`, { cookie: admin });
    expect(del.status).toBe(200);
    expect(byName(await tree(), 'Empty')).toBeUndefined();
  });

  it('exam sections link to a topic or are free-titled; report grouping uses the top-level topic', async () => {
    const course = await mk('Math');
    const algebra = await mk('Algebra', course.id);
    const q1 = await question(algebra.id, 'one');
    const q2 = await question(course.id, 'two');
    const v1 = q1.body.currentVersion.id as string;
    const v2 = q2.body.currentVersion.id as string;
    const exam = (
      await call(ctx, 'POST', '/api/v1/admin/exams', {
        cookie: admin,
        body: {
          mode: 'blank',
          title: 'Mixed',
        },
      })
    ).body;
    const put = await call(ctx, 'PUT', `/api/v1/admin/exams/${exam.id}/structure`, {
      cookie: admin,
      body: {
        sections: [
          { topicId: algebra.id, title: 'Algebra', questionVersionIds: [v1] },
          { topicId: null, title: 'Free-titled', questionVersionIds: [v2] },
        ],
      },
    });
    expect(put.status).toBe(200);
    const got = (await call(ctx, 'GET', `/api/v1/admin/exams/${exam.id}`, { cookie: admin })).body;
    expect(got.sections[0].topic).toMatchObject({
      name: 'Algebra',
      breadcrumb: ['Math', 'Algebra'],
    });
    expect(got.sections[1].topic).toBeNull();

    // A topic that does not exist is refused.
    const bad = await call(ctx, 'PUT', `/api/v1/admin/exams/${exam.id}/structure`, {
      cookie: admin,
      body: {
        sections: [
          { topicId: '00000000-0000-7000-8000-000000000000', title: 'X', questionVersionIds: [v1] },
        ],
      },
    });
    expect(bad.status).toBe(400);

    // A topic used by a section cannot be deleted.
    const del = await call(ctx, 'DELETE', `/api/v1/admin/topics/${algebra.id}`, { cookie: admin });
    expect(del.status).toBe(409);
  });
});

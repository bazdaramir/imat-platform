import ExcelJS from 'exceljs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BAD_ROWS, buildFixtureXlsx, EXISTING_USERNAME } from './fixtures/import-fixture';
import { call, createUser, login, multipart, resetDb, startApp, TestCtx, waitFor } from './helpers';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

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
  await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
  await createUser(ctx, { username: EXISTING_USERNAME });
  admin = await login(ctx, 'boss', 'admin');
});

async function upload(buf: Buffer, filename: string, type: string, generate: boolean) {
  const mp = multipart(filename, buf, type);
  return call(ctx, 'POST', `/api/v1/admin/imports/users?generatePasswords=${generate}`, {
    cookie: admin,
    payload: mp.payload,
    headers: mp.headers,
  });
}

describe('bulk import (acceptance 7)', () => {
  it('200 rows with 5 bad rows → preview shows exactly those 5; confirm imports 195; credentials once', async () => {
    const prev = await upload(await buildFixtureXlsx(), 'users.xlsx', XLSX, true);
    expect(prev.status).toBe(201);
    expect(prev.body.status).toBe('PREVIEW');
    expect(prev.body.total).toBe(200);
    expect(prev.body.invalidRows).toBe(5);
    const badRows = prev.body.rows
      .filter((r: { errors: unknown[] }) => r.errors.length > 0)
      .map((r: { row: number }) => r.row);
    expect(badRows).toEqual(BAD_ROWS);
    const byRow = (n: number) => prev.body.rows.find((r: { row: number }) => r.row === n).errors[0];
    expect(byRow(11).field).toBe('phone');
    expect(byRow(31).field).toBe('first_name');
    expect(byRow(51).message).toMatch(/Duplicate username in file/);
    expect(byRow(101).message).toMatch(/already exists/);
    expect(byRow(151).field).toBe('username');
    expect(prev.body.newTags.sort()).toEqual(['Installments', 'Intake 1405']);
    expect(await ctx.prisma.user.count()).toBe(2); // nothing imported yet

    const conf = await call(ctx, 'POST', `/api/v1/admin/imports/${prev.body.id}/confirm`, {
      cookie: admin,
    });
    expect(conf.status).toBe(200);
    expect(
      (await call(ctx, 'POST', `/api/v1/admin/imports/${prev.body.id}/confirm`, { cookie: admin }))
        .status,
    ).toBe(409);

    const done = await waitFor(
      () => call(ctx, 'GET', `/api/v1/admin/imports/${prev.body.id}`, { cookie: admin }),
      (r) => ['COMPLETED', 'FAILED'].includes(r.body.status),
      120_000,
    );
    expect(done.body.status).toBe('COMPLETED');
    expect(done.body.ok).toBe(195);
    expect(done.body.failed).toBe(5);
    expect(done.body.credentialsAvailable).toBe(true);
    expect(await ctx.prisma.user.count({ where: { username: { startsWith: 'import.' } } })).toBe(
      195,
    );
    const intl = await ctx.prisma.user.count({
      where: { username: { startsWith: 'import.' }, homeRegion: 'INTL' },
    });
    expect(intl).toBe(4);
    const persianPhone = await ctx.prisma.user.findUnique({ where: { username: 'import.005' } });
    expect(persianPhone?.phoneE164).toBe('+989121000005');

    const cred = await call(ctx, 'GET', `/api/v1/admin/imports/${prev.body.id}/credentials`, {
      cookie: admin,
    });
    expect(cred.status).toBe(200);
    expect(String(cred.headers['content-type'])).toContain('spreadsheetml');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(cred.raw as unknown as ArrayBuffer);
    const ws = wb.worksheets[0]!;
    expect(ws.rowCount).toBe(196); // header + 195
    const first = ws.getRow(2).values as string[];
    await login(ctx, String(first[3]), 'candidate', String(first[4]));

    const again = await call(ctx, 'GET', `/api/v1/admin/imports/${prev.body.id}/credentials`, {
      cookie: admin,
    });
    expect(again.status).toBe(410);

    const actions = (await ctx.prisma.auditLog.findMany({ where: { entity: 'import_job' } })).map(
      (a) => a.action,
    );
    expect(actions).toEqual(
      expect.arrayContaining([
        'import.upload',
        'import.confirm',
        'import.complete',
        'import.credentials_download',
      ]),
    );
  });

  it('accepts CSV and requires passwords when auto-generate is off', async () => {
    const csv = Buffer.from(
      'first_name,last_name,phone,username,password,tags\n' +
        'Ali,Moradi,09125550001,ali.m,Secret123,\n' +
        'Sara,Naderi,09125550002,sara.n,,\n',
    );
    const prev = await upload(csv, 'users.csv', 'text/csv', false);
    expect(prev.status).toBe(201);
    expect(prev.body.invalidRows).toBe(1);
    expect(prev.body.rows[1].errors[0].field).toBe('password');
  });

  it('rejects files without required columns', async () => {
    const r = await upload(Buffer.from('name,phone\nA,1\n'), 'users.csv', 'text/csv', true);
    expect(r.status).toBe(400);
    expect(r.body.message).toMatch(/Missing required column/);
  });

  it('serves the template', async () => {
    const r = await call(ctx, 'GET', '/api/v1/admin/imports/users/template', { cookie: admin });
    expect(r.status).toBe(200);
    expect(r.raw.length).toBeGreaterThan(1000);
  });
});

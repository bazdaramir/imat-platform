import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import { IMPORT_COLUMNS } from '@imat/shared';

export interface RawImportRow {
  /** Spreadsheet row number (header = 1, first data row = 2). */
  row: number;
  values: Record<(typeof IMPORT_COLUMNS)[number], string>;
}

export const MAX_IMPORT_ROWS = 5000;

const HEADER_ALIASES: Record<string, (typeof IMPORT_COLUMNS)[number]> = {
  first_name: 'first_name',
  firstname: 'first_name',
  'first name': 'first_name',
  last_name: 'last_name',
  lastname: 'last_name',
  'last name': 'last_name',
  phone: 'phone',
  mobile: 'phone',
  phone_number: 'phone',
  username: 'username',
  user_name: 'username',
  password: 'password',
  tags: 'tags',
  university_tag: 'tags',
  'university tag': 'tags',
  telegram: 'telegram',
  telegram_username: 'telegram',
  home_region: 'home_region',
  region: 'home_region',
};

const BOM_RE = new RegExp(`^${String.fromCharCode(0xfeff)}`);

function canonicalHeader(h: string): (typeof IMPORT_COLUMNS)[number] | undefined {
  return HEADER_ALIASES[h.replace(BOM_RE, '').trim().toLowerCase()];
}

function emptyValues(): RawImportRow['values'] {
  return Object.fromEntries(IMPORT_COLUMNS.map((c) => [c, ''])) as RawImportRow['values'];
}

export class ImportFormatError extends Error {}

export async function parseImportFile(buf: Buffer, filename: string): Promise<RawImportRow[]> {
  const lower = filename.toLowerCase();
  const rows = lower.endsWith('.csv') ? parseCsv(buf) : await parseXlsx(buf);
  if (rows.length > MAX_IMPORT_ROWS) {
    throw new ImportFormatError(
      `The file has ${rows.length} rows; the maximum is ${MAX_IMPORT_ROWS}.`,
    );
  }
  return rows;
}

function parseCsv(buf: Buffer): RawImportRow[] {
  const text = buf.toString('utf8');
  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: false });
  const [header, ...data] = parsed.data;
  if (!header) throw new ImportFormatError('The file is empty.');
  const map = header.map((h) => canonicalHeader(String(h)));
  assertRequiredHeaders(map);
  const out: RawImportRow[] = [];
  data.forEach((cells, i) => {
    if (!cells || cells.every((c) => !String(c ?? '').trim())) return;
    const values = emptyValues();
    cells.forEach((c, j) => {
      const key = map[j];
      if (key) values[key] = String(c ?? '').trim();
    });
    out.push({ row: i + 2, values });
  });
  return out;
}

function cellText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
  if (typeof v === 'string') return v.trim();
  return String(cell.text ?? '').trim();
}

async function parseXlsx(buf: Buffer): Promise<RawImportRow[]> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    throw new ImportFormatError('Could not read the file. Upload a .xlsx or .csv file.');
  }
  const ws = wb.worksheets[0];
  if (!ws) throw new ImportFormatError('The workbook has no sheets.');
  const headerRow = ws.getRow(1);
  const map: ((typeof IMPORT_COLUMNS)[number] | undefined)[] = [];
  headerRow.eachCell({ includeEmpty: true }, (cell, col) => {
    map[col] = canonicalHeader(cellText(cell));
  });
  assertRequiredHeaders(map);
  const out: RawImportRow[] = [];
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const values = emptyValues();
    let any = false;
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      const key = map[col];
      if (!key) return;
      const t = cellText(cell);
      if (t) any = true;
      values[key] = t;
    });
    if (any) out.push({ row: rowNumber, values });
  });
  return out;
}

function assertRequiredHeaders(map: (string | undefined)[]): void {
  const present = new Set(map.filter(Boolean));
  const missing = ['first_name', 'last_name', 'username'].filter((c) => !present.has(c));
  if (missing.length) {
    throw new ImportFormatError(`Missing required column(s): ${missing.join(', ')}.`);
  }
}

export async function buildTemplateXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('users');
  ws.addRow([...IMPORT_COLUMNS]);
  ws.addRow([
    'Mani',
    'Rostami',
    '09123456789',
    'mani.rostami',
    '',
    'Intake 1405;Installments',
    'IR',
  ]);
  ws.getRow(1).font = { bold: true };
  ws.columns.forEach((c) => (c.width = 22));
  const help = wb.addWorksheet('instructions');
  [
    ['Column', 'Required', 'Notes'],
    ['first_name', 'yes', ''],
    ['last_name', 'yes', ''],
    ['phone', 'yes', 'Iranian (09…) or international (+39…). Persian digits are accepted.'],
    ['username', 'yes', '3–32 chars: a–z, 0–9, dot, dash, underscore. Case-insensitive.'],
    ['password', 'no', 'Min 8 chars. Leave empty and tick "auto-generate" to create passwords.'],
    [
      'tags',
      'no',
      'Semicolon-separated, e.g. "Intake 1405;Installments". Missing tags are created.',
    ],
    ['home_region', 'no', 'IR (default) or INTL for candidates abroad.'],
  ].forEach((r) => help.addRow(r));
  help.getRow(1).font = { bold: true };
  help.columns.forEach((c) => (c.width = 30));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function buildCredentialsXlsx(
  rows: { firstName: string; lastName: string; username: string; password: string }[],
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('credentials');
  ws.addRow(['first_name', 'last_name', 'username', 'password']);
  ws.getRow(1).font = { bold: true };
  rows.forEach((r) => ws.addRow([r.firstName, r.lastName, r.username, r.password]));
  ws.columns.forEach((c) => (c.width = 24));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

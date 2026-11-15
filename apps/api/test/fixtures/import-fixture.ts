import ExcelJS from 'exceljs';

/**
 * 200-row bulk-import fixture with exactly 5 bad rows (acceptance 7).
 * Bad rows (spreadsheet row numbers, header = row 1):
 *   row 11  – invalid phone
 *   row 31  – missing first_name
 *   row 51  – duplicate username in file (same as row 2)
 *   row 101 – username already exists in DB ("existing.user")
 *   row 151 – invalid username ("bad user!")
 */
export const BAD_ROWS = [11, 31, 51, 101, 151];
export const EXISTING_USERNAME = 'existing.user';

export function fixtureRows(): string[][] {
  const rows: string[][] = [];
  for (let i = 0; i < 200; i++) {
    const n = String(i).padStart(3, '0');
    const sheetRow = i + 2;
    const row = [
      `First${n}`,
      `Last${n}`,
      `0912${String(1000000 + i).slice(-7)}`,
      `import.${n}`,
      '', // no password → auto-generate
      i % 3 === 0 ? 'Intake 1405;Installments' : 'Intake 1405',
      i % 50 === 7 ? 'INTL' : '',
    ];
    if (sheetRow === 11) row[2] = '12345';
    if (sheetRow === 31) row[0] = '';
    if (sheetRow === 51) row[3] = 'import.000';
    if (sheetRow === 101) row[3] = EXISTING_USERNAME;
    if (sheetRow === 151) row[3] = 'bad user!';
    if (i % 10 === 5) row[2] = row[2]!.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]!); // Persian digits are fine
    rows.push(row);
  }
  return rows;
}

export async function buildFixtureXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('users');
  ws.addRow(['first_name', 'last_name', 'phone', 'username', 'password', 'tags', 'home_region']);
  fixtureRows().forEach((r) => ws.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

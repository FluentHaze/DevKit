import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { processFiles } from './file-workbench';
import { defaults } from './schema';
import type { WorkResult } from './workbench-files';

const params = defaults('spreadsheet');
const xlsx = { ...params, format: 'xlsx' };

async function fixture() {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Data');
  sheet.addRows([
    ['id', 'quantity', 'balance', 'cached', 'note'],
    ['0012', 12, -2.5, { formula: '1-1', result: 0 }, '  007  '],
  ]);
  return new File([await book.xlsx.writeBuffer()], 'test.xlsx');
}

async function reopen(output: WorkResult) {
  const book = new ExcelJS.Workbook();
  const bytes = output.artifacts![0].bytes;
  await book.xlsx.load(new Uint8Array(bytes).buffer);
  return book.worksheets[0];
}

describe('spreadsheet numeric types', () => {
  it('preserves numbers and cached zero on XLSX to JSON and XLSX round trips', async () => {
    const input = await fixture();
    const json = await processFiles('spreadsheet', [input], '', params);
    expect(JSON.parse(json.text)).toEqual([
      { id: '0012', quantity: 12, balance: -2.5, cached: 0, note: '  007  ' },
    ]);
    const sheet = await reopen(await processFiles('spreadsheet', [input], '', xlsx));
    expect(['A2', 'B2', 'C2', 'D2', 'E2'].map((cell) => sheet.getCell(cell).value)).toEqual([
      '0012',
      12,
      -2.5,
      0,
      '  007  ',
    ]);
    expect(sheet.getCell('D2').type).toBe(ExcelJS.ValueType.Number);
  });

  it('writes JSON numbers as XLSX numbers without interpreting formula-like strings', async () => {
    const json = JSON.stringify([{ value: -42, code: '0005', formula: '=1+1', nested: { x: 2 } }]);
    const sheet = await reopen(await processFiles('spreadsheet', [], json, xlsx));
    expect(sheet.getCell('A2').value).toBe(-42);
    expect(sheet.getCell('B2').value).toBe('0005');
    expect(sheet.getCell('C2').type).toBe(ExcelJS.ValueType.String);
    expect(sheet.getCell('C2').value).toBe("'=1+1");
    expect(sheet.getCell('D2').value).toBe('{"x":2}');
  });

  it('keeps CSV formula protection for strings while allowing real negative numbers', async () => {
    const output = await processFiles(
      'spreadsheet',
      [],
      JSON.stringify([{ balance: -2.5, code: '0005', formula: '=1+1', text: '-2+3' }]),
      { ...params, format: 'csv' }
    );
    const content = new TextDecoder().decode(output.artifacts![0].bytes);
    expect(content).toContain("-2.5,0005,'=1+1,'-2+3");
  });

  it('keeps CSV text IDs, preserves native numbers and applies typed deduplication', async () => {
    const input = await fixture();
    const csv = new File(
      ['id,quantity,balance,cached,note\n0012,12,-2.5,0,  007  \n0012,12,-2.5,0,  007  '],
      'text.csv'
    );
    const output = await processFiles('spreadsheet', [input, input, csv], '', {
      ...params,
      unique: true,
      columnNames: 'id,quantity,balance,cached',
      filterColumn: 'id',
      filterValue: '0012',
    });
    expect(JSON.parse(output.text)).toEqual([
      { id: '0012', quantity: 12, balance: -2.5, cached: 0 },
      { id: '0012', quantity: '12', balance: '-2.5', cached: '0' },
    ]);
  });

  it('keeps matching numeric column names compatible across XLSX and CSV', async () => {
    const book = new ExcelJS.Workbook();
    book.addWorksheet('Data').addRows([
      [1, 'id'],
      [2, '0007'],
    ]);
    const files = [
      new File([await book.xlsx.writeBuffer()], 'number.xlsx'),
      new File(['1,id\n2,0008'], 'text.csv'),
    ];
    const output = await processFiles('spreadsheet', files, '', params);
    expect(JSON.parse(output.text)).toEqual([
      { 1: 2, id: '0007' },
      { 1: '2', id: '0008' },
    ]);
  });
});

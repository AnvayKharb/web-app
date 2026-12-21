/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { downloadBlob } from 'app/core/utils/file-download.utils';
import { spreadsheetValue } from './mx-iva-amount';

/** A cell of an exported sheet. */
export interface MxIvaSheetCell {
  /** Amounts as exact decimal strings (or native numbers); anything else as text. */
  value: string | number | null;
  /** The value is an amount: written as a number in the money format when Excel keeps every digit. */
  amount?: boolean;
  colSpan?: number;
  rowSpan?: number;
}

export interface MxIvaSheetRow {
  cells: MxIvaSheetCell[];
  bold?: boolean;
}

/**
 * Exports a rendered table (grouped headers, body and footer) to an Excel workbook. Amount cells
 * carry their exact decimal in `data-value`; it is written as a number when Excel can keep every
 * digit and as text otherwise. Other cells are written as the text shown.
 */
export async function exportTableToExcel(
  table: HTMLTableElement,
  sheetName: string,
  fileName: string,
  title: string,
  fractionDigits: number
): Promise<void> {
  const rows: MxIvaSheetRow[] = [];
  const sections = [
    { section: table.tHead, bold: true },
    { section: table.tBodies[0] ?? null, bold: false },
    { section: table.tFoot, bold: true }
  ];
  for (const { section, bold } of sections) {
    for (const row of Array.from(section?.rows ?? [])) {
      rows.push({
        bold,
        cells: Array.from(row.cells).map((element) => {
          const raw = element.dataset['value'];
          const amount = raw != null && raw !== '';
          return {
            value: amount ? raw : element.textContent?.trim() || null,
            amount,
            colSpan: element.colSpan,
            rowSpan: element.rowSpan
          };
        })
      });
    }
  }
  await exportRowsToExcel(rows, sheetName, fileName, title, fractionDigits);
}

/**
 * Exports rows to an Excel workbook, for data that is not rendered all at once (a paginated table).
 * Spans become merged cells.
 */
export async function exportRowsToExcel(
  rows: MxIvaSheetRow[],
  sheetName: string,
  fileName: string,
  title: string,
  fractionDigits: number
): Promise<void> {
  const excel = await import('exceljs');
  const Workbook = excel.Workbook ?? (excel as unknown as { default: typeof excel }).default.Workbook;
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet(sheetName.slice(0, 31));
  sheet.addRow([title]).font = { bold: true };
  const moneyFormat = fractionDigits > 0 ? `#,##0.${'0'.repeat(fractionDigits)}` : '#,##0';
  const occupied = new Map<number, Set<number>>();
  const taken = (row: number) => occupied.get(row) ?? occupied.set(row, new Set()).get(row);
  let rowNumber = 2;
  for (const row of rows) {
    let column = 1;
    for (const cell of row.cells) {
      while (taken(rowNumber).has(column)) {
        column++;
      }
      const colSpan = Math.max(1, cell.colSpan || 1);
      const rowSpan = Math.max(1, cell.rowSpan || 1);
      const value = cell.amount && typeof cell.value === 'string' ? spreadsheetValue(cell.value) : cell.value;
      const target = sheet.getCell(rowNumber, column);
      target.value = value;
      if (cell.amount && typeof value === 'number') {
        target.numFmt = moneyFormat;
      }
      if (row.bold) {
        target.font = { bold: true };
      }
      if (colSpan > 1 || rowSpan > 1) {
        sheet.mergeCells(rowNumber, column, rowNumber + rowSpan - 1, column + colSpan - 1);
      }
      for (let r = rowNumber; r < rowNumber + rowSpan; r++) {
        for (let c = column; c < column + colSpan; c++) {
          taken(r).add(c);
        }
      }
      column += colSpan;
    }
    rowNumber++;
  }
  sheet.columns.forEach((column) => (column.width = 16));
  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    fileName
  );
}

// The CSV export of the team results (`resultsExport`). Plain strings, no library
// (02-engineering §3). Two things matter here: a cell that a spreadsheet would read
// as a formula is defused (CSV injection), and the file opens with Cyrillic names
// in Excel (a UTF-8 byte order mark).
//
// DEFERRED: Q-K9 — the columns are the default of the open question: employee, job
// title, status, percent. The header row uses stable keys, not translated words.

export interface ResultRow {
  displayName: string;
  jobTitle: string;
  /** `draft`, `submitted` or `reviewed`. */
  status: string;
  /** `null` while nothing is scored. */
  percent: number | null;
}

export const CSV_HEADER = ['employee', 'job_title', 'status', 'percent'] as const;

/** A cell starting with one of these is a formula to Excel, LibreOffice and Sheets. Tab and CR hide one behind whitespace. */
const FORMULA_START = /^[=+\-@\t\r]/;

/** Defuses a formula by a leading apostrophe, then quotes what CSV needs quoted (RFC 4180). */
export function csvCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** A percent is a number the server made, never user text: written plainly, with a dot. */
const percentCell = (percent: number | null): string => (percent === null ? '' : String(percent));

export const CSV_BOM = '﻿';

export function renderResultsCsv(rows: readonly ResultRow[]): string {
  const lines = [
    CSV_HEADER.join(','),
    ...rows.map((r) => [csvCell(r.displayName), csvCell(r.jobTitle), csvCell(r.status), percentCell(r.percent)].join(',')),
  ];
  return `${CSV_BOM}${lines.join('\r\n')}\r\n`;
}

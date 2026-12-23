import type { CsvMeta } from './types';

export interface ParsedDelimitedTable {
  rows: Array<Record<string, string>>;
  meta: CsvMeta;
}

const INVALID_HEADER_RE = /(?:\/\/|:\s|=|^\s*-\s)/;

/**
 * RFC 4180 compliant CSV/TSV parser supporting quoted fields, escaped quotes (""),
 * embedded newlines inside quotes, and both CRLF and LF line endings.
 */
function parseDelimitedRows(
  input: string,
  delimiter: ',' | '\t'
): string[][] | null {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false;
  let justClosedQuote = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
          justClosedQuote = true;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (justClosedQuote) {
      if (ch === delimiter) {
        row.push(field);
        field = '';
        fieldStarted = false;
        justClosedQuote = false;
        continue;
      }
      if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && input[i + 1] === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        fieldStarted = false;
        justClosedQuote = false;
        continue;
      }
      // Unexpected trailing character outside quoted field
      return null;
    }

    if (!fieldStarted && ch === '"') {
      inQuotes = true;
      fieldStarted = true;
      continue;
    }

    if (ch === delimiter) {
      row.push(field);
      field = '';
      fieldStarted = false;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      fieldStarted = false;
      continue;
    }

    if (ch === '"' && delimiter === ',') {
      // Stray quote in an unquoted CSV field (TSV allows raw JSON like {"a":1} unquoted)
      return null;
    }

    field += ch;
    fieldStarted = true;
  }

  if (inQuotes) {
    return null;
  }

  // Push last row unless it is a trailing empty line after EOF newline
  if (fieldStarted || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // Filter out trailing blank rows
  while (
    rows.length > 0 &&
    rows[rows.length - 1].length === 1 &&
    rows[rows.length - 1][0].trim() === ''
  ) {
    rows.pop();
  }

  return rows;
}

function tryParseDelimited(
  text: string,
  delimiter: ',' | '\t',
  options: { forced?: boolean } = {}
): ParsedDelimitedTable | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return null;
  if (!trimmed.includes('\n') && !trimmed.includes('\r')) return null;
  if (!trimmed.includes(delimiter)) return null;

  const lineEnding: '\r\n' | '\n' = text.includes('\r\n') ? '\r\n' : '\n';
  const rows = parseDelimitedRows(text, delimiter);
  if (!rows || rows.length < 2) return null;

  const headerRow = rows[0];
  if (headerRow.length < 2) return null;

  const colCount = headerRow.length;
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].length !== colCount) return null;
  }

  const seenHeaders = new Set<string>();
  const headers: string[] = [];
  for (const rawHeader of headerRow) {
    const h = rawHeader.trim();
    if (!h || h.length > 64 || h.includes('\n') || h.includes('\r')) {
      return null;
    }
    if (!options.forced && INVALID_HEADER_RE.test(h)) {
      return null;
    }
    if (seenHeaders.has(h)) {
      return null;
    }
    seenHeaders.add(h);
    headers.push(h);
  }

  const objects: Array<Record<string, string>> = [];
  for (let r = 1; r < rows.length; r++) {
    const obj: Record<string, string> = {};
    for (let c = 0; c < colCount; c++) {
      obj[headers[c]] = rows[r][c];
    }
    objects.push(obj);
  }

  return {
    rows: objects,
    meta: {
      delimiter,
      lineEnding,
      headers,
    },
  };
}

export function tryParseCsv(
  text: string,
  options: { forced?: boolean } = {}
): ParsedDelimitedTable | null {
  return tryParseDelimited(text, ',', options);
}

export function tryParseTsv(
  text: string,
  options: { forced?: boolean } = {}
): ParsedDelimitedTable | null {
  return tryParseDelimited(text, '\t', options);
}

function escapeDelimitedCell(value: unknown, delimiter: ',' | '\t'): string {
  const str =
    value === null || value === undefined
      ? ''
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value);

  const needsQuoting =
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r');

  if (!needsQuoting) return str;
  return `"${str.replace(/"/g, '""')}"`;
}

export function stringifyDelimited(
  value: unknown,
  meta?: Partial<CsvMeta>
): string {
  const delimiter: ',' | '\t' = meta?.delimiter ?? ',';
  const lineEnding: '\r\n' | '\n' = meta?.lineEnding ?? '\n';

  if (!Array.isArray(value)) {
    return JSON.stringify(value, null, 2);
  }

  if (value.length === 0) {
    if (meta?.headers && meta.headers.length > 0) {
      return meta.headers.map((h) => escapeDelimitedCell(h, delimiter)).join(delimiter);
    }
    return '';
  }

  const allObjects = value.every(
    (item) => typeof item === 'object' && item !== null && !Array.isArray(item)
  );

  if (allObjects) {
    const records = value as Array<Record<string, unknown>>;
    const presentKeys = new Set<string>();
    for (const rec of records) {
      for (const k of Object.keys(rec)) presentKeys.add(k);
    }

    const headers: string[] = [];
    const added = new Set<string>();
    if (meta?.headers) {
      for (const h of meta.headers) {
        if (presentKeys.has(h) && !added.has(h)) {
          headers.push(h);
          added.add(h);
        }
      }
    }
    for (const rec of records) {
      for (const k of Object.keys(rec)) {
        if (!added.has(k)) {
          headers.push(k);
          added.add(k);
        }
      }
    }

    const lines: string[] = [
      headers.map((h) => escapeDelimitedCell(h, delimiter)).join(delimiter),
    ];
    for (const rec of records) {
      lines.push(
        headers.map((h) => escapeDelimitedCell(rec[h], delimiter)).join(delimiter)
      );
    }
    return lines.join(lineEnding);
  }

  if (value.every((item) => Array.isArray(item))) {
    return (value as unknown[][])
      .map((row) => row.map((cell) => escapeDelimitedCell(cell, delimiter)).join(delimiter))
      .join(lineEnding);
  }

  return JSON.stringify(value, null, 2);
}

export function stringifyCsv(value: unknown, meta?: Partial<CsvMeta>): string {
  return stringifyDelimited(value, { ...meta, delimiter: ',' });
}

export function stringifyTsv(value: unknown, meta?: Partial<CsvMeta>): string {
  return stringifyDelimited(value, { ...meta, delimiter: '\t' });
}

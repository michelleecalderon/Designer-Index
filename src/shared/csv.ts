import {
  CATEGORIES,
  ITEM_TYPES,
  PRICING_OPTIONS,
  type ResourceCategory,
  type ResourceItemType,
  type ResourceMeta,
  type ResourcePricing,
} from './constants.ts';
import {
  sanitizeResourceMeta,
  validateResourcePayload,
  type ValidatedResourcePayload,
} from './validation.ts';

export const CSV_COLUMNS = [
  'id',
  'itemType',
  'title',
  'description',
  'category',
  'pricing',
  'tags',
  'url',
  'repoUrl',
  'content',
  'meta',
  'isPublic',
  'createdAt',
  'updatedAt',
] as const;

export const MAX_CSV_IMPORT_BYTES = 900_000;
export const MAX_CSV_IMPORT_ROWS = 1000;

export interface CsvResourceRecord {
  id: number;
  itemType: string;
  title: string;
  description: string;
  category: string;
  pricing: string;
  tags: string[];
  url: string | null;
  repoUrl: string | null;
  content: string | null;
  meta: ResourceMeta | null;
  isPublic: boolean;
  createdAt?: Date | string | null;
  updatedAt?: Date | string | null;
}

export interface CsvImportRowError {
  row: number;
  title?: string;
  error: string;
}

export interface CsvValidImportRow {
  rowNumber: number;
  id: number | null;
  payload: ValidatedResourcePayload;
}

export interface CsvImportParseResult {
  totalRows: number;
  validRows: CsvValidImportRow[];
  errors: CsvImportRowError[];
}

const FORMULA_TRIGGER_CHARS = new Set(['=', '+', '-', '@', '\t', '\r']);

function neutralizeFormulaCell(raw: string): string {
  if (!raw) return '';
  if (FORMULA_TRIGGER_CHARS.has(raw[0])) {
    return `'${raw}`;
  }
  return raw;
}

function restoreFormulaCell(raw: string): string {
  if (raw.length >= 2 && raw[0] === "'" && FORMULA_TRIGGER_CHARS.has(raw[1])) {
    return raw.slice(1);
  }
  return raw;
}

function escapeCsvCell(value: unknown, guardFormula = true): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (guardFormula) {
    text = neutralizeFormulaCell(text);
  }
  if (
    text.includes('"') ||
    text.includes(',') ||
    text.includes('\n') ||
    text.includes('\r')
  ) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function formatIsoTimestamp(value: Date | string | null | undefined): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

/**
 * Serializes the full resource directory (including private items, tags, pricing,
 * and structured metadata) into an RFC 4180 UTF-8 CSV backup with spreadsheet
 * formula protection.
 */
export function serializeResourcesToCsv(rows: CsvResourceRecord[]): string {
  const headerLine = CSV_COLUMNS.join(',');
  const lines = rows.map((row) => {
    const cells = [
      escapeCsvCell(row.id, false),
      escapeCsvCell(row.itemType),
      escapeCsvCell(row.title),
      escapeCsvCell(row.description),
      escapeCsvCell(row.category),
      escapeCsvCell(row.pricing),
      escapeCsvCell(Array.isArray(row.tags) ? row.tags.join(', ') : ''),
      escapeCsvCell(row.url ?? ''),
      escapeCsvCell(row.repoUrl ?? ''),
      escapeCsvCell(row.content ?? ''),
      escapeCsvCell(row.meta ? JSON.stringify(row.meta) : '', false),
      escapeCsvCell(row.isPublic ? 'true' : 'false', false),
      escapeCsvCell(formatIsoTimestamp(row.createdAt), false),
      escapeCsvCell(formatIsoTimestamp(row.updatedAt), false),
    ];
    return cells.join(',');
  });

  return `\uFEFF${[headerLine, ...lines].join('\r\n')}\r\n`;
}

/**
 * Parses RFC 4180 CSV text (including UTF-8 BOM, multiline quoted fields, and
 * escaped "" quotes) into a matrix of strings.
 */
export function parseCsvText(csvText: string): string[][] {
  const normalized = csvText.startsWith('\uFEFF') ? csvText.slice(1) : csvText;
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];

    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (currentField.length > 0) {
        throw new Error('Unexpected quote inside unquoted CSV field.');
      }
      inQuotes = true;
      continue;
    }

    if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && normalized[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentField);
      currentField = '';
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      continue;
    }

    currentField += ch;
  }

  if (inQuotes) {
    throw new Error('CSV contains an unclosed quoted field.');
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((cell) => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

function normalizeHeaderKey(header: string): string {
  return header.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

const HEADER_ALIASES: Record<string, (typeof CSV_COLUMNS)[number]> = {
  id: 'id',
  itemtype: 'itemType',
  type: 'itemType',
  title: 'title',
  name: 'title',
  description: 'description',
  desc: 'description',
  category: 'category',
  pricing: 'pricing',
  price: 'pricing',
  tags: 'tags',
  url: 'url',
  website: 'url',
  link: 'url',
  repourl: 'repoUrl',
  repository: 'repoUrl',
  github: 'repoUrl',
  githuburl: 'repoUrl',
  content: 'content',
  notes: 'content',
  prompt: 'content',
  meta: 'meta',
  metadata: 'meta',
  ispublic: 'isPublic',
  public: 'isPublic',
  visibility: 'isPublic',
  createdat: 'createdAt',
  updatedat: 'updatedAt',
};

function matchCanonicalItemType(raw: string): ResourceItemType | null {
  const clean = raw.trim().toLowerCase();
  if (!clean) return null;
  if (clean === 'website') return 'link';
  if (clean === 'repository') return 'repo';
  return (ITEM_TYPES.find((t) => t === clean) as ResourceItemType | undefined) ?? null;
}

function matchCanonicalCategory(raw: string): ResourceCategory | null {
  const clean = raw.trim().toLowerCase();
  if (!clean) return null;
  return (
    (CATEGORIES.find((cat) => cat.toLowerCase() === clean) as
      | ResourceCategory
      | undefined) ?? null
  );
}

function matchCanonicalPricing(raw: string): ResourcePricing | null {
  const clean = raw.trim().toLowerCase();
  if (!clean) return 'Free';
  return (
    (PRICING_OPTIONS.find((opt) => opt.toLowerCase() === clean) as
      | ResourcePricing
      | undefined) ?? null
  );
}

function parseBooleanCell(raw: string): boolean | null {
  const clean = raw.trim().toLowerCase();
  if (!clean) return true;
  if (clean === 'true' || clean === '1' || clean === 'yes' || clean === 'public') {
    return true;
  }
  if (clean === 'false' || clean === '0' || clean === 'no' || clean === 'private') {
    return false;
  }
  return null;
}

function parseTagsCell(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.filter((t): t is string => typeof t === 'string');
      }
    } catch {
      // Fall back to delimited parsing below.
    }
  }
  return trimmed
    .split(/[,;|]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

/**
 * Parses and validates CSV backup rows for partial import with per-row error
 * reporting so valid rows succeed even if individual rows have issues.
 */
export function parseCsvImportRows(csvText: string): CsvImportParseResult {
  const matrix = parseCsvText(csvText);
  if (matrix.length === 0) {
    throw new Error('The uploaded CSV file is empty.');
  }

  const headerCells = matrix[0];
  const columnMap = new Map<number, (typeof CSV_COLUMNS)[number]>();
  headerCells.forEach((rawHeader, index) => {
    const mapped = HEADER_ALIASES[normalizeHeaderKey(rawHeader)];
    if (mapped) {
      columnMap.set(index, mapped);
    }
  });

  const mappedValues = new Set(columnMap.values());
  if (!mappedValues.has('title') || !mappedValues.has('description') || !mappedValues.has('category')) {
    throw new Error(
      'CSV header must include title, description, and category columns.'
    );
  }

  const dataRows = matrix.slice(1);
  if (dataRows.length === 0) {
    throw new Error('CSV contains headers but no resource rows to import.');
  }
  if (dataRows.length > MAX_CSV_IMPORT_ROWS) {
    throw new Error(
      `CSV exceeds the maximum of ${MAX_CSV_IMPORT_ROWS.toLocaleString()} rows per import.`
    );
  }

  const validRows: CsvValidImportRow[] = [];
  const errors: CsvImportRowError[] = [];

  dataRows.forEach((cells, idx) => {
    const rowNumber = idx + 2; // 1-indexed spreadsheet line including header
    const record: Record<string, string> = {};
    columnMap.forEach((colName, colIndex) => {
      const rawCell = cells[colIndex] ?? '';
      record[colName] = restoreFormulaCell(rawCell);
    });

    const rowTitle = record.title?.trim() || undefined;

    let parsedId: number | null = null;
    if (record.id && record.id.trim() !== '') {
      const numericId = Number(record.id.trim());
      if (!Number.isInteger(numericId) || numericId <= 0) {
        errors.push({
          row: rowNumber,
          title: rowTitle,
          error: 'Column "id" must be a positive whole number when provided.',
        });
        return;
      }
      parsedId = numericId;
    }

    const itemTypeRaw = record.itemType?.trim() || '';
    const inferredType =
      !itemTypeRaw && record.repoUrl?.trim() && !record.url?.trim()
        ? 'repo'
        : !itemTypeRaw && record.url?.trim()
          ? 'link'
          : !itemTypeRaw && record.content?.trim()
            ? 'note'
            : null;
    const itemType = itemTypeRaw
      ? matchCanonicalItemType(itemTypeRaw)
      : inferredType;

    if (!itemType) {
      errors.push({
        row: rowNumber,
        title: rowTitle,
        error: 'Item type must be link, repo, prompt, or note.',
      });
      return;
    }

    const category = matchCanonicalCategory(record.category ?? '');
    if (!category) {
      errors.push({
        row: rowNumber,
        title: rowTitle,
        error: `Unrecognized category "${record.category?.trim() ?? ''}".`,
      });
      return;
    }

    const pricing = matchCanonicalPricing(record.pricing ?? '');
    if (!pricing) {
      errors.push({
        row: rowNumber,
        title: rowTitle,
        error: `Pricing must be Free, Freemium, Paid, or N/A (got "${record.pricing?.trim() ?? ''}").`,
      });
      return;
    }

    const isPublic = parseBooleanCell(record.isPublic ?? '');
    if (isPublic === null) {
      errors.push({
        row: rowNumber,
        title: rowTitle,
        error: `isPublic must be true or false (got "${record.isPublic?.trim() ?? ''}").`,
      });
      return;
    }

    let meta: ResourceMeta | null = null;
    const rawMeta = record.meta?.trim() ?? '';
    if (rawMeta) {
      let decodedMeta: unknown;
      try {
        decodedMeta = JSON.parse(rawMeta);
      } catch {
        errors.push({
          row: rowNumber,
          title: rowTitle,
          error: 'Metadata column contains invalid JSON.',
        });
        return;
      }
      meta = sanitizeResourceMeta(decodedMeta);
      if (!meta) {
        errors.push({
          row: rowNumber,
          title: rowTitle,
          error: 'Metadata JSON does not match a supported font_pairing, palette, or component shape.',
        });
        return;
      }
    }

    const validated = validateResourcePayload({
      itemType,
      title: record.title ?? '',
      description: record.description ?? '',
      category,
      pricing,
      tags: parseTagsCell(record.tags ?? ''),
      url: record.url?.trim() || null,
      repoUrl: record.repoUrl?.trim() || null,
      content: record.content?.trim() || null,
      meta,
      isPublic,
    });

    if (validated.ok === false) {
      errors.push({
        row: rowNumber,
        title: rowTitle,
        error: validated.error,
      });
      return;
    }

    validRows.push({
      rowNumber,
      id: parsedId,
      payload: validated.data,
    });
  });

  return {
    totalRows: dataRows.length,
    validRows,
    errors,
  };
}

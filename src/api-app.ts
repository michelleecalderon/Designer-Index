import compression from 'compression';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { checkDatabaseHealth } from './db/index.ts';
import {
  bulkCreateResources,
  bulkOperateResources,
  createResource,
  deleteResource,
  findDuplicateResourceMatches,
  getAISearchCandidates,
  getAllResourcesForAdmin,
  getExistingTagVocabulary,
  getPublicResources,
  getResourcesCount,
  incrementResourceUsage,
  updateResource,
  type DuplicateLookupCandidate,
  type DuplicateLookupRow,
  type ResourceQueryOptions,
  type ResourceWriteInput,
} from './db/resources.ts';
import {
  checkAndRecordSearchRateLimit,
  getCachedPublicSearch,
  invalidatePublicSearchCache,
  setCachedPublicSearch,
} from './db/search-state.ts';
import { getOrCreateUser } from './db/users.ts';
import {
  classifyResourceInput,
  type ClassifiedResource,
} from './lib/ai-classifier.ts';
import {
  searchResourcesWithAI,
  type AISearchResult,
  type SearchableResource,
} from './lib/ai-search.ts';
import { inspectPastedUrl, type UrlMetadataResult } from './lib/url-metadata.ts';
import {
  createAuthMiddleware,
  isAdminConfigured,
  isAdminUser,
  type AuthRequest,
  type VerifyIdTokenFn,
} from './middleware/auth.ts';
import {
  CSV_IMPORT_CHUNK_SIZE,
  getResourceDuplicateKeys,
  MAX_CSV_IMPORT_BYTES,
  parseCsvImportRows,
  serializeResourcesToCsv,
  type CsvDuplicateMode,
  type CsvImportRowError,
  type CsvResourceRecord,
} from './shared/csv.ts';
import {
  validateBulkResourceAction,
  validateQuickResourcePatch,
  validateResourcePayload,
  type ValidatedBulkAction,
} from './shared/validation.ts';

export const SEARCH_RATE_LIMIT_MAX = 12;
export const SEARCH_RATE_WINDOW_MS = 60_000;
export const CLASSIFY_RATE_LIMIT_MAX = 20;
export const CLASSIFY_RATE_WINDOW_MS = 60_000;
export const USAGE_RATE_LIMIT_MAX = 45;
export const USAGE_RATE_WINDOW_MS = 60_000;
export const AI_SEARCH_MAX_CANDIDATES = 80;
export const AI_SEARCH_CACHE_TTL_MS = 60_000;

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline' https://apis.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline' https:",
  "font-src 'self' data: https:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://*.firebaseapp.com wss://*.firebaseio.com",
  "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
].join('; ');

export interface ApiAppDeps {
  verifyIdToken?: VerifyIdTokenFn;
  checkDatabaseHealth: () => Promise<boolean>;
  getPublicResources: (options?: ResourceQueryOptions) => Promise<unknown[]>;
  getAllResourcesForAdmin: (options?: ResourceQueryOptions) => Promise<unknown[]>;
  getResourcesCount: (includePrivate: boolean) => Promise<number>;
  findDuplicateResourceMatches: (
    candidates: DuplicateLookupCandidate[]
  ) => Promise<DuplicateLookupRow[]>;
  getAISearchCandidates: (
    query: string,
    includePrivate: boolean,
    maxCandidates?: number
  ) => Promise<SearchableResource[]>;
  createResource: (input: ResourceWriteInput) => Promise<unknown>;
  bulkCreateResources: (
    inputs: ResourceWriteInput[],
    chunkSize?: number
  ) => Promise<unknown[]>;
  updateResource: (
    id: number,
    input: Partial<ResourceWriteInput>
  ) => Promise<unknown | null>;
  deleteResource: (id: number) => Promise<{ id: number } | null>;
  bulkOperateResources: (action: ValidatedBulkAction) => Promise<{
    affectedCount: number;
    updatedItems?: unknown[];
    deletedIds?: number[];
  }>;
  incrementResourceUsage: (
    id: number,
    includePrivate: boolean
  ) => Promise<{
    id: number;
    usageCount: number;
    lastUsedAt: Date | string | null;
  } | null>;
  getOrCreateUser: (
    uid: string,
    email: string
  ) => Promise<{ id: number; uid: string; email: string }>;
  getExistingTagVocabulary: (limit?: number) => Promise<string[]>;
  checkAndRecordSearchRateLimit: (
    ip: string,
    maxHits?: number,
    windowMs?: number,
    scope?: string
  ) => Promise<boolean>;
  getCachedPublicSearch: (query: string) => Promise<AISearchResult | null>;
  setCachedPublicSearch: (
    query: string,
    result: AISearchResult,
    ttlMs?: number
  ) => Promise<void>;
  invalidatePublicSearchCache: () => Promise<void>;
  inspectPastedUrl: (rawInput: string) => Promise<UrlMetadataResult>;
  classifyResourceInput: (
    rawInput: string,
    urlMeta: UrlMetadataResult,
    existingTags?: string[]
  ) => Promise<ClassifiedResource>;
  searchResourcesWithAI: (
    query: string,
    catalog: SearchableResource[]
  ) => Promise<AISearchResult>;
}

const DEFAULT_DEPS: ApiAppDeps = {
  checkDatabaseHealth,
  getPublicResources,
  getAllResourcesForAdmin,
  getResourcesCount,
  findDuplicateResourceMatches,
  getAISearchCandidates,
  createResource,
  bulkCreateResources,
  updateResource,
  deleteResource,
  bulkOperateResources,
  incrementResourceUsage,
  getOrCreateUser,
  getExistingTagVocabulary,
  checkAndRecordSearchRateLimit,
  getCachedPublicSearch,
  setCachedPublicSearch,
  invalidatePublicSearchCache,
  inspectPastedUrl,
  classifyResourceInput,
  searchResourcesWithAI,
};

function getFriendlyGeminiStatusAndMessage(
  error: unknown,
  fallbackMessage: string
): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : fallbackMessage;
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 503, message: raw };
  }
  if (raw.toLowerCase().includes('timed out')) {
    return { status: 504, message: raw };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'AI service is temporarily busy. Please try again shortly.',
    };
  }
  return { status: 500, message: raw || fallbackMessage };
}

/**
 * Builds the Express API application with injectable dependencies so production
 * runs directly against Cloud SQL + Firebase Admin while offline tests can exercise
 * real HTTP routes deterministically.
 */
export function createApiApp(overrides: Partial<ApiAppDeps> = {}): Express {
  const deps: ApiAppDeps = { ...DEFAULT_DEPS, ...overrides };
  const { attachOptionalAuth, requireAdmin } = createAuthMiddleware(
    deps.verifyIdToken
  );

  const app = express();

  // Disable X-Powered-By header and trust the Cloud Run / Nginx proxy for req.ip.
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Compress API JSON and Vite/static text payloads cleanly.
  app.use(compression());

  // Apply iframe-compatible security headers (omitting X-Frame-Options so preview embedding works
  // and permitting Google Sign-In popups via Cross-Origin-Opener-Policy).
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()'
    );
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
    next();
  });

  // Parse JSON request bodies cleanly (for resource CRUD, AI classification, and CSV imports).
  app.use(express.json({ limit: '2.5mb' }));

  // Live health check verifying both Express and Cloud SQL responsiveness.
  app.get('/api/health', async (_req, res) => {
    const dbHealthy = await deps.checkDatabaseHealth();
    res.setHeader('Cache-Control', 'no-store');
    res.status(dbHealthy ? 200 : 503).json({
      ok: dbHealthy,
      db: dbHealthy ? 'ok' : 'unavailable',
      service: 'curated-index',
      timestamp: new Date().toISOString(),
    });
  });

  // Verifies the caller's Firebase ID token and reports whether they match ADMIN_UID or verified ADMIN_EMAIL.
  app.get('/api/auth/session', attachOptionalAuth, async (req: AuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Authorization');
    const adminConfigured = isAdminConfigured();
    const admin = isAdminUser(req.user);
    if (admin && req.user?.uid) {
      try {
        await deps.getOrCreateUser(req.user.uid, req.user.email ?? '');
      } catch (error) {
        console.error('Failed to sync admin user record:', error);
      }
    }
    res.json({
      authenticated: Boolean(req.user),
      isAdmin: admin,
      adminConfigured,
      email: req.user?.email ?? null,
      uid: req.user?.uid ?? null,
    });
  });

  // Returns public resources (is_public = true) to visitors, or all resources to the verified admin.
  // Supports optional ?limit=&offset= pagination parameters while preserving bounded full-index responses.
  app.get('/api/resources', attachOptionalAuth, async (req: AuthRequest, res) => {
    try {
      res.setHeader('Vary', 'Authorization');
      const admin = isAdminUser(req.user);
      res.setHeader('Cache-Control', 'no-store');

      const rawLimit = req.query.limit;
      const rawOffset = req.query.offset;
      const hasPaginationParams =
        rawLimit !== undefined || rawOffset !== undefined;

      const parsedLimit =
        typeof rawLimit === 'string' && rawLimit.trim() !== ''
          ? Number(rawLimit)
          : undefined;
      const parsedOffset =
        typeof rawOffset === 'string' && rawOffset.trim() !== ''
          ? Number(rawOffset)
          : undefined;

      if (
        parsedLimit !== undefined &&
        (!Number.isInteger(parsedLimit) || parsedLimit <= 0)
      ) {
        return res.status(400).json({ error: 'Invalid limit parameter.' });
      }
      if (
        parsedOffset !== undefined &&
        (!Number.isInteger(parsedOffset) || parsedOffset < 0)
      ) {
        return res.status(400).json({ error: 'Invalid offset parameter.' });
      }

      const queryOptions: ResourceQueryOptions = {
        limit: parsedLimit,
        offset: parsedOffset,
      };

      const items = admin
        ? await deps.getAllResourcesForAdmin(queryOptions)
        : await deps.getPublicResources(queryOptions);

      let totalCount = items.length;
      if (
        hasPaginationParams &&
        ('getResourcesCount' in overrides ||
          deps.getResourcesCount === DEFAULT_DEPS.getResourcesCount)
      ) {
        try {
          totalCount = await deps.getResourcesCount(admin);
        } catch {
          totalCount = items.length;
        }
      }

      res.json({
        items,
        totalCount,
        isAdmin: admin,
      });
    } catch (error) {
      console.error('Failed to fetch resources:', error);
      res.status(500).json({ error: 'Unable to load resources right now.' });
    }
  });

  // Admin-only full directory CSV backup export (includes public + private items, tags, pricing, and metadata).
  app.get('/api/resources/export', requireAdmin, async (_req: AuthRequest, res) => {
    try {
      const items = (await deps.getAllResourcesForAdmin()) as CsvResourceRecord[];
      const csv = serializeResourcesToCsv(items);
      const dateStamp = new Date().toISOString().slice(0, 10);

      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Vary', 'Authorization');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="curated-index-backup-${dateStamp}.csv"`
      );
      res.status(200).send(csv);
    } catch (error) {
      console.error('Failed to export CSV backup:', error);
      res.status(500).json({ error: 'Unable to export CSV backup right now.' });
    }
  });

  // Admin-only CSV backup & Notion link import:
  // - Supports duplicateMode: 'skip' (default) or 'update'
  // - Deduplicates against indexed DB matches AND within the same uploaded CSV file
  // - Inserts new records in chunked database transactions
  app.post('/api/resources/import', requireAdmin, async (req: AuthRequest, res) => {
    const rawCsv = typeof req.body?.csv === 'string' ? req.body.csv : '';
    if (!rawCsv.trim()) {
      return res
        .status(400)
        .json({ error: 'Please select a non-empty CSV file to import.' });
    }
    if (Buffer.byteLength(rawCsv, 'utf8') > MAX_CSV_IMPORT_BYTES) {
      return res.status(413).json({
        error: 'CSV file is too large (max 2 MB per import).',
      });
    }

    const rawDuplicateMode = req.body?.duplicateMode;
    let duplicateMode: CsvDuplicateMode = 'skip';
    if (rawDuplicateMode !== undefined) {
      if (rawDuplicateMode !== 'skip' && rawDuplicateMode !== 'update') {
        return res.status(400).json({
          error: 'duplicateMode must be either "skip" or "update".',
        });
      }
      duplicateMode = rawDuplicateMode;
    }

    let parsedImport: ReturnType<typeof parseCsvImportRows>;
    try {
      parsedImport = parseCsvImportRows(rawCsv);
    } catch (error) {
      return res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : 'Unable to read the uploaded CSV file.',
      });
    }

    try {
      const lookupCandidates: DuplicateLookupCandidate[] =
        parsedImport.validRows.map((row) => ({
          id: row.id,
          title: row.payload.title,
          url: row.payload.url,
          repoUrl: row.payload.repoUrl,
        }));

      const useDirectDuplicateQuery =
        'findDuplicateResourceMatches' in overrides ||
        !('getAllResourcesForAdmin' in overrides);

      const existingItems: DuplicateLookupRow[] = useDirectDuplicateQuery
        ? await deps.findDuplicateResourceMatches(lookupCandidates)
        : ((await deps.getAllResourcesForAdmin()) as DuplicateLookupRow[]);

      const byId = new Map<number, DuplicateLookupRow>();
      const byCanonicalUrl = new Map<string, DuplicateLookupRow>();
      const byTitle = new Map<string, DuplicateLookupRow>();

      const indexExistingRecord = (record: DuplicateLookupRow) => {
        if (!record || typeof record.id !== 'number') return;
        byId.set(record.id, record);
        const { urlKeys, titleKey } = getResourceDuplicateKeys(record);
        for (const key of urlKeys) {
          if (!byCanonicalUrl.has(key)) {
            byCanonicalUrl.set(key, record);
          }
        }
        if (titleKey && !byTitle.has(titleKey)) {
          byTitle.set(titleKey, record);
        }
      };

      for (const existing of existingItems) {
        indexExistingRecord(existing);
      }

      const dbUser =
        req.user?.uid && req.user.email
          ? await deps.getOrCreateUser(req.user.uid, req.user.email)
          : null;

      let created = 0;
      let updated = 0;
      let duplicatesSkipped = 0;
      const errors: CsvImportRowError[] = [...parsedImport.errors];

      const seenInFileUrlKeys = new Set<string>();
      const seenInFileTitleKeys = new Set<string>();
      const pendingBatchInserts: Array<{
        rowNumber: number;
        input: ResourceWriteInput;
      }> = [];

      for (const row of parsedImport.validRows) {
        const { urlKeys, titleKey } = getResourceDuplicateKeys(row.payload);

        // Catch duplicates repeated inside the same CSV file (e.g. trailing-slash variants)
        const isInFileDuplicate =
          urlKeys.some((key) => seenInFileUrlKeys.has(key)) ||
          Boolean(titleKey && seenInFileTitleKeys.has(titleKey));

        for (const key of urlKeys) seenInFileUrlKeys.add(key);
        if (titleKey) seenInFileTitleKeys.add(titleKey);

        if (isInFileDuplicate) {
          duplicatesSkipped += 1;
          continue;
        }

        let match: DuplicateLookupRow | undefined =
          row.id !== null ? byId.get(row.id) : undefined;
        if (!match) {
          for (const key of urlKeys) {
            const urlHit = byCanonicalUrl.get(key);
            if (urlHit) {
              match = urlHit;
              break;
            }
          }
        }
        if (!match && titleKey) {
          match = byTitle.get(titleKey);
        }

        if (match) {
          if (duplicateMode === 'skip') {
            duplicatesSkipped += 1;
            continue;
          }

          try {
            const saved = (await deps.updateResource(
              match.id,
              row.payload
            )) as DuplicateLookupRow | null;
            if (saved) {
              indexExistingRecord(saved);
              updated += 1;
            } else {
              pendingBatchInserts.push({
                rowNumber: row.rowNumber,
                input: {
                  ...row.payload,
                  userId: dbUser?.id ?? null,
                  ...(row.createdAt ? { createdAt: row.createdAt } : {}),
                },
              });
            }
          } catch (rowError) {
            console.error(`CSV import update row ${row.rowNumber} failed:`, rowError);
            errors.push({
              row: row.rowNumber,
              title: row.payload.title,
              error: 'Could not update this row in the database.',
            });
          }
          continue;
        }

        pendingBatchInserts.push({
          rowNumber: row.rowNumber,
          input: {
            ...row.payload,
            userId: dbUser?.id ?? null,
            ...(row.createdAt ? { createdAt: row.createdAt } : {}),
          },
        });
      }

      if (pendingBatchInserts.length > 0) {
        const useBulkInsert =
          'bulkCreateResources' in overrides ||
          !('createResource' in overrides);

        if (useBulkInsert) {
          for (
            let i = 0;
            i < pendingBatchInserts.length;
            i += CSV_IMPORT_CHUNK_SIZE
          ) {
            const chunk = pendingBatchInserts.slice(
              i,
              i + CSV_IMPORT_CHUNK_SIZE
            );
            try {
              const inserted = await deps.bulkCreateResources(
                chunk.map((item) => item.input),
                CSV_IMPORT_CHUNK_SIZE
              );
              created += inserted.length;
            } catch (chunkError) {
              console.error('CSV chunked batch insert failed:', chunkError);
              for (const entry of chunk) {
                errors.push({
                  row: entry.rowNumber,
                  title: entry.input.title,
                  error: 'Could not save this row to the database.',
                });
              }
            }
          }
        } else {
          for (const entry of pendingBatchInserts) {
            try {
              await deps.createResource(entry.input);
              created += 1;
            } catch (rowError) {
              console.error(
                `CSV import insert row ${entry.rowNumber} failed:`,
                rowError
              );
              errors.push({
                row: entry.rowNumber,
                title: entry.input.title,
                error: 'Could not save this row to the database.',
              });
            }
          }
        }
      }

      if (created > 0 || updated > 0) {
        await deps.invalidatePublicSearchCache();
      }

      errors.sort((a, b) => a.row - b.row);

      res.json({
        totalRows: parsedImport.totalRows,
        created,
        updated,
        duplicatesSkipped,
        skipped: duplicatesSkipped + errors.length,
        duplicateMode,
        errors,
      });
    } catch (error) {
      console.error('Failed to import CSV backup:', error);
      res.status(500).json({ error: 'Unable to import CSV backup right now.' });
    }
  });

  // Admin-only Create endpoint (C in CRUD).
  app.post('/api/resources', requireAdmin, async (req: AuthRequest, res) => {
    const parsed = validateResourcePayload(req.body);
    if (parsed.ok === false) {
      return res.status(400).json({ error: parsed.error });
    }

    try {
      const dbUser =
        req.user?.uid && req.user.email
          ? await deps.getOrCreateUser(req.user.uid, req.user.email)
          : null;

      const created = await deps.createResource({
        ...parsed.data,
        userId: dbUser?.id ?? null,
      });
      await deps.invalidatePublicSearchCache();
      res.status(201).json({ item: created });
    } catch (error) {
      console.error('Failed to create resource:', error);
      res.status(500).json({ error: 'Unable to create resource right now.' });
    }
  });

  // Admin-only Update endpoint (U in CRUD).
  app.patch('/api/resources/:id', requireAdmin, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid resource ID.' });
    }

    const parsed = validateResourcePayload(req.body);
    if (parsed.ok === false) {
      return res.status(400).json({ error: parsed.error });
    }

    try {
      const updated = await deps.updateResource(id, parsed.data);
      if (!updated) {
        return res.status(404).json({ error: 'Resource not found.' });
      }
      await deps.invalidatePublicSearchCache();
      res.json({ item: updated });
    } catch (error) {
      console.error('Failed to update resource:', error);
      res.status(500).json({ error: 'Unable to update resource right now.' });
    }
  });

  // Admin-only partial quick-edit endpoint for inline /admin table actions.
  app.patch(
    '/api/resources/:id/quick',
    requireAdmin,
    async (req: AuthRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid resource ID.' });
      }

      const parsed = validateQuickResourcePatch(req.body);
      if (parsed.ok === false) {
        return res.status(400).json({ error: parsed.error });
      }

      try {
        const updated = await deps.updateResource(id, parsed.data);
        if (!updated) {
          return res.status(404).json({ error: 'Resource not found.' });
        }
        await deps.invalidatePublicSearchCache();
        res.setHeader('Cache-Control', 'no-store');
        res.json({ item: updated });
      } catch (error) {
        console.error('Failed to quick-update resource:', error);
        res
          .status(500)
          .json({ error: 'Unable to update resource field right now.' });
      }
    }
  );

  // Admin-only bulk database endpoint (visibility toggle, category move, pricing, usage reset, delete).
  app.post('/api/resources/bulk', requireAdmin, async (req: AuthRequest, res) => {
    const parsed = validateBulkResourceAction(req.body);
    if (parsed.ok === false) {
      return res.status(400).json({ error: parsed.error });
    }

    try {
      const result = await deps.bulkOperateResources(parsed.data);
      await deps.invalidatePublicSearchCache();
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        action: parsed.data.action,
        affectedCount: result.affectedCount,
        updatedItems: result.updatedItems ?? [],
        deletedIds: result.deletedIds ?? [],
      });
    } catch (error) {
      console.error('Failed bulk resource operation:', error);
      res
        .status(500)
        .json({ error: 'Unable to apply bulk changes right now.' });
    }
  });

  // Public (and Admin-aware) usage counter endpoint for tracking opens and visits.
  app.post(
    '/api/resources/:id/use',
    attachOptionalAuth,
    async (req: AuthRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid resource ID.' });
      }

      const clientIp = req.ip || 'unknown';
      const rateAllowed = await deps.checkAndRecordSearchRateLimit(
        clientIp,
        USAGE_RATE_LIMIT_MAX,
        USAGE_RATE_WINDOW_MS,
        'usage'
      );
      if (!rateAllowed) {
        return res.status(429).json({
          error: 'Too many usage updates right now. Please slow down briefly.',
        });
      }

      const admin = isAdminUser(req.user);
      try {
        const updated = await deps.incrementResourceUsage(id, admin);
        if (!updated) {
          return res.status(404).json({ error: 'Resource not found.' });
        }
        res.setHeader('Cache-Control', 'no-store');
        res.json({
          id: updated.id,
          usageCount: updated.usageCount,
          lastUsedAt: updated.lastUsedAt,
        });
      } catch (error) {
        console.error('Failed to increment resource usage:', error);
        res
          .status(500)
          .json({ error: 'Unable to record resource usage right now.' });
      }
    }
  );

  // Admin-only Delete endpoint (D in CRUD).
  app.delete('/api/resources/:id', requireAdmin, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid resource ID.' });
    }

    try {
      const deleted = await deps.deleteResource(id);
      if (!deleted) {
        return res.status(404).json({ error: 'Resource not found.' });
      }
      await deps.invalidatePublicSearchCache();
      res.json({ deletedId: deleted.id });
    } catch (error) {
      console.error('Failed to delete resource:', error);
      res.status(500).json({ error: 'Unable to delete resource right now.' });
    }
  });

  // Admin-only AI Auto-Classifier (Magic Paste -> Structured JSON Output).
  app.post('/api/classify', requireAdmin, async (req: AuthRequest, res) => {
    const rawInput =
      typeof req.body?.input === 'string' ? req.body.input.trim() : '';

    if (!rawInput) {
      return res
        .status(400)
        .json({ error: 'Please paste a URL, prompt, or note to classify.' });
    }
    if (rawInput.length > 8000) {
      return res
        .status(400)
        .json({ error: 'Pasted input is too long (max 8,000 characters).' });
    }

    const rateKey = req.user?.uid || req.ip || 'unknown';
    const rateAllowed = await deps.checkAndRecordSearchRateLimit(
      rateKey,
      CLASSIFY_RATE_LIMIT_MAX,
      CLASSIFY_RATE_WINDOW_MS,
      'classify'
    );
    if (!rateAllowed) {
      return res.status(429).json({
        error: 'Too many classification requests. Please wait a minute and try again.',
      });
    }

    try {
      const [urlMeta, existingTags] = await Promise.all([
        deps.inspectPastedUrl(rawInput),
        deps.getExistingTagVocabulary(60),
      ]);
      const classified = await deps.classifyResourceInput(
        rawInput,
        urlMeta,
        existingTags
      );
      res.json({ classified });
    } catch (error) {
      console.error('AI classification failed:', error);
      const { status, message } = getFriendlyGeminiStatusAndMessage(
        error,
        'Unable to classify this input right now.'
      );
      res.status(status).json({ error: message });
    }
  });

  // Public (and Admin-aware) AI Semantic Search grounded strictly on stored DB rows.
  app.post('/api/search', attachOptionalAuth, async (req: AuthRequest, res) => {
    const rawQuery =
      typeof req.body?.query === 'string' ? req.body.query.trim() : '';

    if (!rawQuery) {
      return res.status(400).json({ error: 'Please enter a search question.' });
    }
    if (rawQuery.length > 200) {
      return res
        .status(400)
        .json({ error: 'Search query is too long (max 200 characters).' });
    }

    const clientIp = req.ip || 'unknown';
    const rateAllowed = await deps.checkAndRecordSearchRateLimit(
      clientIp,
      SEARCH_RATE_LIMIT_MAX,
      SEARCH_RATE_WINDOW_MS,
      'search'
    );
    if (!rateAllowed) {
      return res.status(429).json({
        error: 'Too many AI searches right now. Please wait a minute and try again.',
      });
    }

    const admin = isAdminUser(req.user);
    if (!admin) {
      const cached = await deps.getCachedPublicSearch(rawQuery);
      if (cached) {
        return res.json(cached);
      }
    }

    try {
      const candidates = await deps.getAISearchCandidates(
        rawQuery,
        admin,
        AI_SEARCH_MAX_CANDIDATES
      );

      const result = await deps.searchResourcesWithAI(rawQuery, candidates);

      if (!admin) {
        await deps.setCachedPublicSearch(
          rawQuery,
          result,
          AI_SEARCH_CACHE_TTL_MS
        );
      }

      res.json(result);
    } catch (error) {
      console.error('AI search failed:', error);
      const { status, message } = getFriendlyGeminiStatusAndMessage(
        error,
        'Unable to complete AI search right now.'
      );
      res.status(status).json({ error: message });
    }
  });

  // Global JSON error middleware so malformed JSON or oversized bodies never return raw HTML stack traces.
  app.use(
    (
      err: Error & { type?: string; status?: number },
      _req: Request,
      res: Response,
      next: NextFunction
    ) => {
      if (res.headersSent) {
        return next(err);
      }
      if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
        return res.status(400).json({ error: 'Invalid JSON request body.' });
      }
      if (err.type === 'entity.too.large') {
        return res
          .status(413)
          .json({ error: 'Request payload is too large (max 2.5 MB).' });
      }
      console.error('Unhandled API error:', err);
      return res
        .status(err.status && err.status >= 400 && err.status < 600 ? err.status : 500)
        .json({ error: 'An unexpected server error occurred.' });
    }
  );

  return app;
}

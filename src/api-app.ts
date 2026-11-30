import express, { type Express } from 'express';
import {
  createResource,
  deleteResource,
  getAISearchCandidates,
  getAllResourcesForAdmin,
  getExistingTagVocabulary,
  getPublicResources,
  updateResource,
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
import { validateResourcePayload } from './shared/validation.ts';

export const SEARCH_RATE_LIMIT_MAX = 12;
export const SEARCH_RATE_WINDOW_MS = 60_000;
export const AI_SEARCH_MAX_CANDIDATES = 80;
export const AI_SEARCH_CACHE_TTL_MS = 60_000;

export interface ApiAppDeps {
  verifyIdToken?: VerifyIdTokenFn;
  getPublicResources: () => Promise<unknown[]>;
  getAllResourcesForAdmin: () => Promise<unknown[]>;
  getAISearchCandidates: (
    query: string,
    includePrivate: boolean,
    maxCandidates?: number
  ) => Promise<SearchableResource[]>;
  createResource: (input: ResourceWriteInput) => Promise<unknown>;
  updateResource: (
    id: number,
    input: Partial<ResourceWriteInput>
  ) => Promise<unknown | null>;
  deleteResource: (id: number) => Promise<{ id: number } | null>;
  getOrCreateUser: (
    uid: string,
    email: string
  ) => Promise<{ id: number; uid: string; email: string }>;
  getExistingTagVocabulary: (limit?: number) => Promise<string[]>;
  checkAndRecordSearchRateLimit: (
    ip: string,
    maxHits?: number,
    windowMs?: number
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
  getPublicResources,
  getAllResourcesForAdmin,
  getAISearchCandidates,
  createResource,
  updateResource,
  deleteResource,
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

  // Trust the Cloud Run / Nginx proxy so req.ip reflects the real client address.
  app.set('trust proxy', 1);

  // Parse JSON request bodies cleanly (for resource CRUD and AI classification).
  app.use(express.json({ limit: '1mb' }));

  // Simple health check route so we can verify the Express backend is alive.
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'curated-index',
      timestamp: new Date().toISOString(),
    });
  });

  // Verifies the caller's Firebase ID token and reports whether they match ADMIN_UID or verified ADMIN_EMAIL.
  app.get('/api/auth/session', attachOptionalAuth, async (req: AuthRequest, res) => {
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
  app.get('/api/resources', attachOptionalAuth, async (req: AuthRequest, res) => {
    try {
      const admin = isAdminUser(req.user);
      const items = admin
        ? await deps.getAllResourcesForAdmin()
        : await deps.getPublicResources();

      res.json({
        items,
        isAdmin: admin,
      });
    } catch (error) {
      console.error('Failed to fetch resources:', error);
      res.status(500).json({ error: 'Unable to load resources right now.' });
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
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to classify this input right now.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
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
      SEARCH_RATE_WINDOW_MS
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
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to complete AI search right now.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
      res.status(status).json({ error: message });
    }
  });

  return app;
}

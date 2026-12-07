import { and, desc, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { SearchableResource } from '../lib/ai-search.ts';
import type { ResourceMeta } from '../shared/constants.ts';
import type { ValidatedBulkAction } from '../shared/validation.ts';
import { db } from './index.ts';
import { resources } from './schema.ts';

export const MAX_DIRECTORY_QUERY_LIMIT = 2000;
export const IMPORT_TRANSACTION_CHUNK_SIZE = 50;

export interface ResourceWriteInput {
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
  usageCount?: number;
  lastUsedAt?: Date | null;
  userId?: number | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface DuplicateLookupCandidate {
  id?: number | null;
  title: string;
  url: string | null;
  repoUrl: string | null;
}

export interface DuplicateLookupRow {
  id: number;
  itemType: string;
  title: string;
  url: string | null;
  repoUrl: string | null;
}

export interface ResourceQueryOptions {
  limit?: number;
  offset?: number;
}

function resolveBoundedLimit(limit: number | undefined): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) {
    return MAX_DIRECTORY_QUERY_LIMIT;
  }
  return Math.min(Math.floor(limit), MAX_DIRECTORY_QUERY_LIMIT);
}

function resolveBoundedOffset(offset: number | undefined): number {
  if (typeof offset !== 'number' || !Number.isFinite(offset) || offset < 0) {
    return 0;
  }
  return Math.floor(offset);
}

// Public query: strictly filters to rows where is_public = true so private notes never leak.
export async function getPublicResources(options: ResourceQueryOptions = {}) {
  try {
    const limit = resolveBoundedLimit(options.limit);
    const offset = resolveBoundedOffset(options.offset);
    return await db
      .select()
      .from(resources)
      .where(eq(resources.isPublic, true))
      .orderBy(desc(resources.createdAt), desc(resources.id))
      .limit(limit)
      .offset(offset);
  } catch (error) {
    console.error('Database query failed (getPublicResources):', error);
    throw new Error('Failed to load public resources.', { cause: error });
  }
}

// Admin query: returns both public and private resources for the authenticated curator.
export async function getAllResourcesForAdmin(options: ResourceQueryOptions = {}) {
  try {
    const limit = resolveBoundedLimit(options.limit);
    const offset = resolveBoundedOffset(options.offset);
    return await db
      .select()
      .from(resources)
      .orderBy(desc(resources.createdAt), desc(resources.id))
      .limit(limit)
      .offset(offset);
  } catch (error) {
    console.error('Database query failed (getAllResourcesForAdmin):', error);
    throw new Error('Failed to load resources.', { cause: error });
  }
}

export async function getResourcesCount(includePrivate: boolean): Promise<number> {
  try {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(resources)
      .where(includePrivate ? undefined : eq(resources.isPublic, true));
    return rows[0]?.count ?? 0;
  } catch (error) {
    console.error('Database count query failed (getResourcesCount):', error);
    throw new Error('Failed to count resources.', { cause: error });
  }
}

const SEARCH_STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'for',
  'from',
  'how',
  'i',
  'in',
  'is',
  'it',
  'me',
  'my',
  'of',
  'on',
  'or',
  'some',
  'that',
  'the',
  'to',
  'tools',
  'tool',
  'with',
]);

function tokenizeSearchQuery(query: string): string[] {
  const rawTokens = query
    .toLowerCase()
    .split(/[^a-z0-9#+-]+/)
    .map((t) => t.replace(/^#+/, '').trim())
    .filter((t) => t.length >= 2 && !SEARCH_STOPWORDS.has(t));

  const unique = Array.from(new Set(rawTokens)).slice(0, 6);
  if (unique.length === 0 && query.trim()) {
    return [query.trim().toLowerCase().slice(0, 40)];
  }
  return unique;
}

/**
 * Bounds the catalog passed to Gemini:
 * - When the visible catalog has <= maxCandidates (80) items, returns all of them.
 * - When larger, pre-filters with tokenized ILIKE conditions and ranks the top 80
 *   candidates across title, tags, category, description, repo URL, meta, and content.
 */
export async function getAISearchCandidates(
  query: string,
  includePrivate: boolean,
  maxCandidates = 80
): Promise<SearchableResource[]> {
  try {
    const baseFilter = includePrivate ? undefined : eq(resources.isPublic, true);

    const selectShape = {
      id: resources.id,
      itemType: resources.itemType,
      title: resources.title,
      description: resources.description,
      category: resources.category,
      pricing: resources.pricing,
      tags: resources.tags,
      repoUrl: resources.repoUrl,
      content: sql<string | null>`left(${resources.content}, 360)`,
      meta: resources.meta,
    };

    const recentRows = await db
      .select(selectShape)
      .from(resources)
      .where(baseFilter)
      .orderBy(desc(resources.createdAt), desc(resources.id))
      .limit(maxCandidates + 1);

    if (recentRows.length <= maxCandidates) {
      return recentRows;
    }

    const tokens = tokenizeSearchQuery(query);
    if (tokens.length === 0) {
      return recentRows.slice(0, maxCandidates);
    }

    const tokenMatchFilter = or(
      ...tokens.map((token) => {
        const pattern = `%${token}%`;
        return sql`(
          ${resources.title} ILIKE ${pattern} OR
          array_to_string(${resources.tags}, ' ') ILIKE ${pattern} OR
          ${resources.category} ILIKE ${pattern} OR
          ${resources.description} ILIKE ${pattern} OR
          coalesce(${resources.repoUrl}, '') ILIKE ${pattern} OR
          coalesce(${resources.meta}::text, '') ILIKE ${pattern} OR
          coalesce(left(${resources.content}, 600), '') ILIKE ${pattern}
        )`;
      })
    );

    const scoreParts: SQL[] = tokens.map((token) => {
      const pattern = `%${token}%`;
      return sql`(
        CASE WHEN ${resources.title} ILIKE ${pattern} THEN 5 ELSE 0 END +
        CASE WHEN array_to_string(${resources.tags}, ' ') ILIKE ${pattern} THEN 4 ELSE 0 END +
        CASE WHEN ${resources.category} ILIKE ${pattern} THEN 3 ELSE 0 END +
        CASE WHEN ${resources.description} ILIKE ${pattern} THEN 2 ELSE 0 END +
        CASE WHEN (
          coalesce(${resources.repoUrl}, '') || ' ' ||
          coalesce(${resources.meta}::text, '') || ' ' ||
          coalesce(left(${resources.content}, 600), '')
        ) ILIKE ${pattern} THEN 1 ELSE 0 END
      )`;
    });

    const totalScore = sql.join(scoreParts, sql` + `);

    const filteredCandidates = await db
      .select(selectShape)
      .from(resources)
      .where(baseFilter ? and(baseFilter, tokenMatchFilter) : tokenMatchFilter)
      .orderBy(desc(totalScore), desc(resources.createdAt), desc(resources.id))
      .limit(maxCandidates);

    if (filteredCandidates.length >= 8) {
      return filteredCandidates;
    }

    // Pad with most recent rows if strict token match returned very few rows
    const seenIds = new Set(filteredCandidates.map((row) => row.id));
    for (const row of recentRows) {
      if (!seenIds.has(row.id)) {
        filteredCandidates.push(row);
        seenIds.add(row.id);
      }
      if (filteredCandidates.length >= maxCandidates) break;
    }
    return filteredCandidates;
  } catch (error) {
    console.error('Database query failed (getAISearchCandidates):', error);
    throw new Error('Failed to load searchable resources.', { cause: error });
  }
}

function extractHostPattern(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return host ? `%${host}%` : null;
  } catch {
    return null;
  }
}

/**
 * Lightweight SQL lookup returning only candidate rows matching incoming CSV IDs,
 * titles, or hostnames so duplicate detection avoids loading full table blobs.
 */
export async function findDuplicateResourceMatches(
  candidates: DuplicateLookupCandidate[]
): Promise<DuplicateLookupRow[]> {
  if (candidates.length === 0) return [];

  const ids = Array.from(
    new Set(
      candidates
        .map((c) => c.id)
        .filter((id): id is number => typeof id === 'number' && id > 0)
    )
  );
  const lowerTitles = Array.from(
    new Set(
      candidates
        .map((c) => c.title.trim().toLowerCase())
        .filter(Boolean)
    )
  );
  const hostPatterns = Array.from(
    new Set(
      candidates
        .flatMap((c) => [extractHostPattern(c.url), extractHostPattern(c.repoUrl)])
        .filter((p): p is string => Boolean(p))
    )
  );

  const clauses: SQL[] = [];

  for (let i = 0; i < ids.length; i += 200) {
    clauses.push(inArray(resources.id, ids.slice(i, i + 200)));
  }
  for (let i = 0; i < lowerTitles.length; i += 200) {
    const slice = lowerTitles.slice(i, i + 200);
    clauses.push(inArray(sql`lower(trim(${resources.title}))`, slice));
  }
  for (let i = 0; i < hostPatterns.length; i += 50) {
    const slice = hostPatterns.slice(i, i + 50);
    for (const pattern of slice) {
      clauses.push(
        sql`(${resources.url} ILIKE ${pattern} OR ${resources.repoUrl} ILIKE ${pattern})`
      );
    }
  }

  if (clauses.length === 0) return [];

  try {
    const results: DuplicateLookupRow[] = [];
    const seenIds = new Set<number>();

    // Execute in bounded OR batches so generated SQL never becomes excessively wide
    for (let i = 0; i < clauses.length; i += 40) {
      const batchCondition = or(...clauses.slice(i, i + 40));
      const rows = await db
        .select({
          id: resources.id,
          itemType: resources.itemType,
          title: resources.title,
          url: resources.url,
          repoUrl: resources.repoUrl,
        })
        .from(resources)
        .where(batchCondition);

      for (const row of rows) {
        if (!seenIds.has(row.id)) {
          seenIds.add(row.id);
          results.push(row);
        }
      }
    }

    return results;
  } catch (error) {
    console.error('Database query failed (findDuplicateResourceMatches):', error);
    throw new Error('Failed to check existing resources for duplicates.', {
      cause: error,
    });
  }
}

export async function createResource(input: ResourceWriteInput) {
  try {
    const [created] = await db
      .insert(resources)
      .values({
        itemType: input.itemType,
        title: input.title,
        description: input.description,
        category: input.category,
        pricing: input.pricing,
        tags: input.tags,
        url: input.url,
        repoUrl: input.repoUrl,
        content: input.content,
        meta: input.meta,
        isPublic: input.isPublic,
        userId: input.userId ?? null,
        ...(input.createdAt ? { createdAt: input.createdAt } : {}),
        ...(input.updatedAt ? { updatedAt: input.updatedAt } : {}),
      })
      .returning();

    return created;
  } catch (error) {
    console.error('Database insert failed (createResource):', error);
    throw new Error('Failed to save resource.', { cause: error });
  }
}

/**
 * Inserts validated resources in chunked database transactions for high throughput
 * and atomic per-chunk safety during large CSV imports.
 */
export async function bulkCreateResources(
  inputs: ResourceWriteInput[],
  chunkSize = IMPORT_TRANSACTION_CHUNK_SIZE
) {
  if (inputs.length === 0) return [];
  const safeChunkSize = Math.max(1, Math.min(chunkSize, 100));
  const insertedAll: Array<typeof resources.$inferSelect> = [];

  try {
    for (let i = 0; i < inputs.length; i += safeChunkSize) {
      const chunk = inputs.slice(i, i + safeChunkSize);
      const insertedChunk = await db.transaction(async (tx) => {
        return await tx
          .insert(resources)
          .values(
            chunk.map((input) => ({
              itemType: input.itemType,
              title: input.title,
              description: input.description,
              category: input.category,
              pricing: input.pricing,
              tags: input.tags,
              url: input.url,
              repoUrl: input.repoUrl,
              content: input.content,
              meta: input.meta,
              isPublic: input.isPublic,
              userId: input.userId ?? null,
              ...(input.createdAt ? { createdAt: input.createdAt } : {}),
              ...(input.updatedAt ? { updatedAt: input.updatedAt } : {}),
            }))
          )
          .returning();
      });
      insertedAll.push(...insertedChunk);
    }
    return insertedAll;
  } catch (error) {
    console.error('Database batch insert failed (bulkCreateResources):', error);
    throw new Error('Failed to batch-save imported resources.', { cause: error });
  }
}

export async function updateResource(id: number, input: Partial<ResourceWriteInput>) {
  try {
    const [updated] = await db
      .update(resources)
      .set({
        ...input,
        updatedAt: new Date(),
      })
      .where(eq(resources.id, id))
      .returning();

    return updated ?? null;
  } catch (error) {
    console.error('Database update failed (updateResource):', error);
    throw new Error('Failed to update resource.', { cause: error });
  }
}

export async function deleteResource(id: number) {
  try {
    const [deleted] = await db
      .delete(resources)
      .where(eq(resources.id, id))
      .returning();

    return deleted ?? null;
  } catch (error) {
    console.error('Database delete failed (deleteResource):', error);
    throw new Error('Failed to delete resource.', { cause: error });
  }
}

export async function bulkOperateResources(action: ValidatedBulkAction): Promise<{
  affectedCount: number;
  updatedItems?: unknown[];
  deletedIds?: number[];
}> {
  try {
    return await db.transaction(async (tx) => {
      const now = new Date();
      if (action.action === 'delete') {
        const deleted = await tx
          .delete(resources)
          .where(inArray(resources.id, action.ids))
          .returning({ id: resources.id });
        return {
          affectedCount: deleted.length,
          deletedIds: deleted.map((row) => row.id),
        };
      }

      if (action.action === 'set_visibility') {
        const updated = await tx
          .update(resources)
          .set({ isPublic: action.isPublic, updatedAt: now })
          .where(inArray(resources.id, action.ids))
          .returning();
        return { affectedCount: updated.length, updatedItems: updated };
      }

      if (action.action === 'set_category') {
        const updated = await tx
          .update(resources)
          .set({ category: action.category, updatedAt: now })
          .where(inArray(resources.id, action.ids))
          .returning();
        return { affectedCount: updated.length, updatedItems: updated };
      }

      if (action.action === 'set_pricing') {
        const updated = await tx
          .update(resources)
          .set({ pricing: action.pricing, updatedAt: now })
          .where(inArray(resources.id, action.ids))
          .returning();
        return { affectedCount: updated.length, updatedItems: updated };
      }

      const updated = await tx
        .update(resources)
        .set({ usageCount: 0, lastUsedAt: null, updatedAt: now })
        .where(inArray(resources.id, action.ids))
        .returning();
      return { affectedCount: updated.length, updatedItems: updated };
    });
  } catch (error) {
    console.error('Database bulk operation failed:', error);
    throw new Error('Failed to complete bulk operation.', { cause: error });
  }
}

export async function incrementResourceUsage(
  id: number,
  includePrivate: boolean
) {
  try {
    const condition = includePrivate
      ? eq(resources.id, id)
      : and(eq(resources.id, id), eq(resources.isPublic, true));

    const [updated] = await db
      .update(resources)
      .set({
        usageCount: sql`${resources.usageCount} + 1`,
        lastUsedAt: new Date(),
      })
      .where(condition)
      .returning({
        id: resources.id,
        usageCount: resources.usageCount,
        lastUsedAt: resources.lastUsedAt,
      });

    return updated ?? null;
  } catch (error) {
    console.error('Database update failed (incrementResourceUsage):', error);
    throw new Error('Failed to record resource usage.', { cause: error });
  }
}

// Aggregates canonical tags directly in PostgreSQL without scanning full rows into Node memory.
export async function getExistingTagVocabulary(limit = 60): Promise<string[]> {
  const boundedLimit = Math.max(1, Math.min(Math.floor(limit), 200));
  try {
    const result = await db.execute<{ tag: string }>(sql`
      SELECT lower(trim(tag)) AS tag
      FROM ${resources}, unnest(${resources.tags}) AS tag
      WHERE trim(tag) <> ''
      GROUP BY lower(trim(tag))
      ORDER BY count(*) DESC, tag ASC
      LIMIT ${boundedLimit}
    `);

    return result.rows
      .map((row) => row.tag)
      .filter((tag): tag is string => typeof tag === 'string' && tag.length > 0);
  } catch (error) {
    console.error('Database query failed (getExistingTagVocabulary):', error);
    return [];
  }
}

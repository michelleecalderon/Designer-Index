import { and, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { SearchableResource } from '../lib/ai-search.ts';
import type { ResourceMeta } from '../shared/constants.ts';
import type { ValidatedBulkAction } from '../shared/validation.ts';
import { db } from './index.ts';
import { resources } from './schema.ts';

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
}

// Public query: strictly filters to rows where is_public = true so private notes never leak.
export async function getPublicResources() {
  try {
    return await db
      .select()
      .from(resources)
      .where(eq(resources.isPublic, true))
      .orderBy(desc(resources.createdAt), desc(resources.id));
  } catch (error) {
    console.error('Database query failed (getPublicResources):', error);
    throw new Error('Failed to load public resources.', { cause: error });
  }
}

// Admin query: returns both public and private resources for the authenticated curator.
export async function getAllResourcesForAdmin() {
  try {
    return await db
      .select()
      .from(resources)
      .orderBy(desc(resources.createdAt), desc(resources.id));
  } catch (error) {
    console.error('Database query failed (getAllResourcesForAdmin):', error);
    throw new Error('Failed to load resources.', { cause: error });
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
 * - When larger, runs a parameterized SQL relevance scoring query to select the
 *   top 80 candidates across title, tags, category, description, repo URL, meta, and content.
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

    return await db
      .select(selectShape)
      .from(resources)
      .where(baseFilter)
      .orderBy(desc(totalScore), desc(resources.createdAt), desc(resources.id))
      .limit(maxCandidates);
  } catch (error) {
    console.error('Database query failed (getAISearchCandidates):', error);
    throw new Error('Failed to load searchable resources.', { cause: error });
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
      })
      .returning();

    return created;
  } catch (error) {
    console.error('Database insert failed (createResource):', error);
    throw new Error('Failed to save resource.', { cause: error });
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

// Returns the top canonical tags already used in the directory so AI classification reuses them.
export async function getExistingTagVocabulary(limit = 60): Promise<string[]> {
  try {
    const rows = await db.select({ tags: resources.tags }).from(resources);
    const counts = new Map<string, number>();
    for (const row of rows) {
      for (const tag of row.tags) {
        const clean = tag.trim().toLowerCase();
        if (clean) {
          counts.set(clean, (counts.get(clean) ?? 0) + 1);
        }
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, limit)
      .map(([tag]) => tag);
  } catch (error) {
    console.error('Database query failed (getExistingTagVocabulary):', error);
    return [];
  }
}

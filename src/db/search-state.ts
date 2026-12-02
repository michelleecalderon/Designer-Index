import crypto from 'crypto';
import { and, eq, gt, lt, lte, sql } from 'drizzle-orm';
import type { AISearchResult } from '../lib/ai-search.ts';
import { db } from './index.ts';
import { aiSearchCache, searchRateLimits } from './schema.ts';

function hashIpKey(scope: string, ip: string): string {
  return crypto
    .createHash('sha256')
    .update(`${scope}:${ip.trim() || 'unknown'}`)
    .digest('hex')
    .slice(0, 32);
}

/**
 * Shared PostgreSQL fixed-window rate limiter safe across multiple Cloud Run instances.
 * Atomically resets expired windows or increments active windows in one statement.
 */
export async function checkAndRecordSearchRateLimit(
  ip: string,
  maxHits = 12,
  windowMs = 60_000,
  scope = 'search'
): Promise<boolean> {
  const ipKey = hashIpKey(scope, ip);
  const windowSeconds = Math.max(1, Math.floor(windowMs / 1000));

  try {
    const result = await db
      .insert(searchRateLimits)
      .values({
        ipKey,
        windowStart: sql`now()`,
        hitCount: 1,
        updatedAt: sql`now()`,
      })
      .onConflictDoUpdate({
        target: searchRateLimits.ipKey,
        set: {
          windowStart: sql`CASE WHEN ${searchRateLimits.windowStart} < now() - make_interval(secs => ${windowSeconds}) THEN now() ELSE ${searchRateLimits.windowStart} END`,
          hitCount: sql`CASE WHEN ${searchRateLimits.windowStart} < now() - make_interval(secs => ${windowSeconds}) THEN 1 ELSE ${searchRateLimits.hitCount} + 1 END`,
          updatedAt: sql`now()`,
        },
      })
      .returning({ hitCount: searchRateLimits.hitCount });

    // Opportunistically prune stale entries (~2% of calls) so the table stays tiny.
    if (Math.random() < 0.02) {
      await db
        .delete(searchRateLimits)
        .where(lt(searchRateLimits.updatedAt, sql`now() - interval '10 minutes'`));
    }

    const hitCount = result[0]?.hitCount ?? 1;
    return hitCount <= maxHits;
  } catch (error) {
    console.error('Database rate limit check failed:', error);
    // Fail open only on transient DB errors rather than breaking search, or rethrow.
    // Returning true here preserves search availability if the rate-limit row lock hiccups.
    return true;
  }
}

/**
 * Retrieves a non-expired cached public AI search response from PostgreSQL.
 */
export async function getCachedPublicSearch(
  rawQuery: string
): Promise<AISearchResult | null> {
  const queryKey = rawQuery.trim().toLowerCase();
  if (!queryKey) return null;

  try {
    const rows = await db
      .select({
        matchedIds: aiSearchCache.matchedIds,
        summary: aiSearchCache.summary,
      })
      .from(aiSearchCache)
      .where(
        and(
          eq(aiSearchCache.queryKey, queryKey),
          gt(aiSearchCache.expiresAt, sql`now()`)
        )
      )
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return {
      matchedIds: row.matchedIds,
      summary: row.summary,
    };
  } catch (error) {
    console.error('Database search cache read failed:', error);
    return null;
  }
}

/**
 * Stores a public AI search response in PostgreSQL with a short TTL.
 */
export async function setCachedPublicSearch(
  rawQuery: string,
  result: AISearchResult,
  ttlMs = 60_000
): Promise<void> {
  const queryKey = rawQuery.trim().toLowerCase();
  if (!queryKey) return;

  const expiresAt = new Date(Date.now() + ttlMs);

  try {
    await db
      .insert(aiSearchCache)
      .values({
        queryKey,
        matchedIds: result.matchedIds,
        summary: result.summary,
        expiresAt,
      })
      .onConflictDoUpdate({
        target: aiSearchCache.queryKey,
        set: {
          matchedIds: result.matchedIds,
          summary: result.summary,
          expiresAt,
          createdAt: sql`now()`,
        },
      });

    // Opportunistically clean expired cache rows (~5% of writes).
    if (Math.random() < 0.05) {
      await db
        .delete(aiSearchCache)
        .where(lte(aiSearchCache.expiresAt, sql`now()`));
    }
  } catch (error) {
    console.error('Database search cache write failed:', error);
  }
}

/**
 * Clears all cached public AI search responses when directory items change.
 */
export async function invalidatePublicSearchCache(): Promise<void> {
  try {
    await db.delete(aiSearchCache);
  } catch (error) {
    console.error('Database search cache invalidation failed:', error);
  }
}

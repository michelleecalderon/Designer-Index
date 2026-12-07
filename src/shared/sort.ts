import type { ResourceItem } from './constants.ts';

export const SORT_OPTIONS = [
  'newest',
  'most_used',
  'updated',
  'oldest',
  'title_asc',
  'title_desc',
] as const;

export type SortOption = (typeof SORT_OPTIONS)[number];

export const DEFAULT_SORT_OPTION: SortOption = 'newest';

export const SORT_OPTION_META: Record<
  SortOption,
  { label: string; hint: string }
> = {
  newest: { label: 'Recently added', hint: 'Newest' },
  most_used: { label: 'Most used', hint: 'Popular' },
  updated: { label: 'Recently updated', hint: 'Edited' },
  oldest: { label: 'Oldest first', hint: 'Earliest' },
  title_asc: { label: 'Title A–Z', hint: 'A → Z' },
  title_desc: { label: 'Title Z–A', hint: 'Z → A' },
};

export function parseSortOption(value: string | null | undefined): SortOption {
  if (
    value === 'newest' ||
    value === 'most_used' ||
    value === 'updated' ||
    value === 'oldest' ||
    value === 'title_asc' ||
    value === 'title_desc'
  ) {
    return value;
  }
  return DEFAULT_SORT_OPTION;
}

function toEpochMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

const titleCollator = new Intl.Collator(undefined, {
  sensitivity: 'base',
  numeric: true,
});

function compareMostUsed(
  a: { id: number; createdAt: string; usageCount?: number; lastUsedAt?: string | null },
  b: { id: number; createdAt: string; usageCount?: number; lastUsedAt?: string | null }
): number {
  const usageDiff = (b.usageCount ?? 0) - (a.usageCount ?? 0);
  if (usageDiff !== 0) return usageDiff;

  const lastUsedDiff = toEpochMs(b.lastUsedAt) - toEpochMs(a.lastUsedAt);
  if (lastUsedDiff !== 0) return lastUsedDiff;

  const createdDiff = toEpochMs(b.createdAt) - toEpochMs(a.createdAt);
  if (createdDiff !== 0) return createdDiff;

  return b.id - a.id;
}

export function sortResources<
  T extends Pick<ResourceItem, 'id' | 'title' | 'createdAt' | 'updatedAt'> & {
    usageCount?: number;
    lastUsedAt?: string | null;
  },
>(items: readonly T[], sortBy: SortOption): T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    if (sortBy === 'most_used') {
      return compareMostUsed(a, b);
    }

    if (sortBy === 'oldest') {
      const diff = toEpochMs(a.createdAt) - toEpochMs(b.createdAt);
      return diff !== 0 ? diff : a.id - b.id;
    }

    if (sortBy === 'updated') {
      const updatedDiff =
        toEpochMs(b.updatedAt || b.createdAt) -
        toEpochMs(a.updatedAt || a.createdAt);
      if (updatedDiff !== 0) return updatedDiff;
      const createdDiff = toEpochMs(b.createdAt) - toEpochMs(a.createdAt);
      return createdDiff !== 0 ? createdDiff : b.id - a.id;
    }

    if (sortBy === 'title_asc') {
      const titleDiff = titleCollator.compare(a.title, b.title);
      if (titleDiff !== 0) return titleDiff;
      return toEpochMs(b.createdAt) - toEpochMs(a.createdAt) || b.id - a.id;
    }

    if (sortBy === 'title_desc') {
      const titleDiff = titleCollator.compare(b.title, a.title);
      if (titleDiff !== 0) return titleDiff;
      return toEpochMs(b.createdAt) - toEpochMs(a.createdAt) || b.id - a.id;
    }

    // Default: 'newest' (Recently added)
    const createdDiff = toEpochMs(b.createdAt) - toEpochMs(a.createdAt);
    return createdDiff !== 0 ? createdDiff : b.id - a.id;
  });

  return copy;
}

export function selectMostUsedResources<
  T extends Pick<ResourceItem, 'id' | 'createdAt'> & {
    usageCount?: number;
    lastUsedAt?: string | null;
  },
>(items: readonly T[], limit = 8): T[] {
  const copy = [...items];
  copy.sort(compareMostUsed);
  return copy.slice(0, Math.max(0, limit));
}

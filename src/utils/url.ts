import type { ResourceItem } from '../shared/constants.ts';
import { normalizeUrlForCompare } from '../shared/tags.ts';

/**
 * Validates external URLs so only http: and https: links can be rendered in href attributes.
 * Blocks javascript: or data: URIs before they ever reach the DOM.
 */
export function getSafeHref(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getHostname(rawUrl: string | null | undefined): string | null {
  const safe = getSafeHref(rawUrl);
  if (!safe) return null;
  try {
    return new URL(safe).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

export function getFaviconUrl(rawUrl: string | null | undefined): string | null {
  const host = getHostname(rawUrl);
  if (!host) return null;
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
}

/**
 * Extracts a concise "owner/repo" label for GitHub URLs, falling back to hostname + path.
 */
export function getRepoDisplayLabel(rawUrl: string | null | undefined): string | null {
  const safe = getSafeHref(rawUrl);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.replace(/^www\./, '');
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (host === 'github.com' && segments.length >= 2) {
      return `${segments[0]}/${segments[1]}`;
    }
    const path = segments.slice(0, 2).join('/');
    return path ? `${host}/${path}` : host;
  } catch {
    return null;
  }
}

export type ResourceIdentifierKind =
  | 'font_pairing'
  | 'palette'
  | 'component'
  | 'prompt'
  | 'note';

export type LeftCornerSlot =
  | { kind: 'type'; typeKind: ResourceIdentifierKind }
  | { kind: 'repo'; href: string }
  | { kind: 'favicon'; href: string }
  | { kind: 'none' };

export interface ResourceCornerSlots {
  left: LeftCornerSlot;
  rightRepoHref: string | null;
  rightFaviconHref: string | null;
  safeHref: string | null;
  safeRepoHref: string | null;
  isRepoOnly: boolean;
}

/**
 * Resolves unified top-left and top-right icon slots across cards, carousel, and modal:
 * 1. Non-link primary resources (font pairing, palette, component, prompt, note):
 *    type identifier at top-left; optional repo and/or website favicon link at top-right.
 * 2. Repo-only resources (no separate website URL):
 *    clickable GitHub logo at top-left only; top-right stays empty.
 * 3. Website / dual-link resources:
 *    clickable website favicon link at top-left; optional GitHub logo link at top-right.
 */
export function resolveResourceCornerSlots(
  item: Pick<ResourceItem, 'itemType' | 'url' | 'repoUrl' | 'meta'>
): ResourceCornerSlots {
  let safeHref = getSafeHref(item.url);
  let safeRepoHref = getSafeHref(item.repoUrl);

  if (
    safeHref &&
    safeRepoHref &&
    normalizeUrlForCompare(safeHref) === normalizeUrlForCompare(safeRepoHref)
  ) {
    safeHref = null;
  }

  if (item.itemType === 'repo' && !safeRepoHref && safeHref) {
    safeRepoHref = safeHref;
    safeHref = null;
  }

  let typeKind: ResourceIdentifierKind | null = null;
  if (item.meta?.kind === 'font_pairing') {
    typeKind = 'font_pairing';
  } else if (item.meta?.kind === 'palette') {
    typeKind = 'palette';
  } else if (item.meta?.kind === 'component') {
    typeKind = 'component';
  } else if (item.itemType === 'prompt') {
    typeKind = 'prompt';
  } else if (item.itemType === 'note') {
    typeKind = 'note';
  }

  if (typeKind) {
    return {
      left: { kind: 'type', typeKind },
      rightRepoHref: safeRepoHref,
      rightFaviconHref: safeHref,
      safeHref,
      safeRepoHref,
      isRepoOnly: false,
    };
  }

  if (!safeHref && safeRepoHref) {
    return {
      left: { kind: 'repo', href: safeRepoHref },
      rightRepoHref: null,
      rightFaviconHref: null,
      safeHref: null,
      safeRepoHref,
      isRepoOnly: true,
    };
  }

  if (safeHref) {
    return {
      left: { kind: 'favicon', href: safeHref },
      rightRepoHref: safeRepoHref,
      rightFaviconHref: null,
      safeHref,
      safeRepoHref,
      isRepoOnly: false,
    };
  }

  return {
    left: { kind: 'none' },
    rightRepoHref: null,
    rightFaviconHref: null,
    safeHref: null,
    safeRepoHref: null,
    isRepoOnly: false,
  };
}

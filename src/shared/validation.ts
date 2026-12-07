import {
  CATEGORIES,
  FONT_SOURCES,
  ITEM_TYPES,
  PRICING_OPTIONS,
  type FontSource,
  type ResourceCategory,
  type ResourceItemType,
  type ResourceMeta,
  type ResourcePricing,
} from './constants.ts';
import { normalizeTags, normalizeUrlForCompare } from './tags.ts';

export const RESOURCE_LIMITS = {
  titleMax: 160,
  descriptionMax: 1000,
  urlMax: 2048,
  contentMax: 20_000,
  tagMaxCount: 4,
  fontMax: 60,
  fontStylesheetMax: 512,
  aestheticMax: 60,
  sampleTextMax: 120,
  frameworkMax: 40,
  paletteMaxCount: 8,
} as const;

const ALLOWED_FONT_HOSTS = new Set([
  'fonts.googleapis.com',
  'fonts.bunny.net',
  'api.fontshare.com',
  'use.typekit.net',
  'p.typekit.net',
  'rsms.me',
]);

export interface ValidatedResourcePayload {
  itemType: ResourceItemType;
  title: string;
  description: string;
  category: ResourceCategory;
  pricing: ResourcePricing;
  tags: string[];
  url: string | null;
  repoUrl: string | null;
  content: string | null;
  meta: ResourceMeta | null;
  isPublic: boolean;
}

/**
 * Normalizes and validates hex color codes (#RGB or #RRGGBB) into uppercase #RRGGBB strings.
 */
export function normalizeHexColors(raw: string | string[]): string[] {
  const parts = Array.isArray(raw)
    ? raw
    : raw
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  const seen = new Set<string>();
  const result: string[] = [];

  for (const part of parts) {
    const prefixed = part.startsWith('#') ? part : `#${part}`;
    if (/^#[0-9a-fA-F]{6}$/.test(prefixed)) {
      const upper = prefixed.toUpperCase();
      if (!seen.has(upper)) {
        seen.add(upper);
        result.push(upper);
      }
    } else if (/^#[0-9a-fA-F]{3}$/.test(prefixed)) {
      const r = prefixed[1];
      const g = prefixed[2];
      const b = prefixed[3];
      const expanded = `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
      if (!seen.has(expanded)) {
        seen.add(expanded);
        result.push(expanded);
      }
    }
    if (result.length >= RESOURCE_LIMITS.paletteMaxCount) break;
  }

  return result;
}

/**
 * Allowlists safe web font family characters (letters, digits, spaces, hyphens, underscores, dots).
 */
export function sanitizeFontFamily(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9\s\-._]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, RESOURCE_LIMITS.fontMax);
}

/**
 * Normalizes Adobe Fonts (Typekit) kit IDs or allowlisted HTTPS foundry stylesheet URLs.
 * Rejects non-HTTPS or unapproved external hosts to prevent unsafe CSS injection.
 */
export function normalizeFontStylesheetUrl(
  raw: string | undefined | null,
  source?: FontSource
): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return null;

  // Support bare Adobe Fonts project/kit IDs (e.g. "abc1def") cleanly
  if (
    (source === 'adobe' || !trimmed.includes('/')) &&
    /^[a-zA-Z0-9]{4,16}$/.test(trimmed)
  ) {
    return `https://use.typekit.net/${trimmed}.css`;
  }

  if (trimmed.length > RESOURCE_LIMITS.fontStylesheetMax) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    const isAllowed =
      ALLOWED_FONT_HOSTS.has(host) ||
      host.endsWith('.typekit.net') ||
      host.endsWith('.fontshare.com');
    if (!isAllowed) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Returns true when a valid HTTP(S) URL points directly to a GitHub repository (github.com/owner/repo).
 */
export function isGithubRepoUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host !== 'github.com') return false;
    const segments = parsed.pathname.split('/').filter(Boolean);
    return segments.length >= 2;
  } catch {
    return false;
  }
}

function validateHttpUrl(
  rawValue: unknown,
  fieldLabel: string
): { ok: true; value: string | null } | { ok: false; error: string } {
  const raw = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (!raw) {
    return { ok: true, value: null };
  }
  if (raw.length > RESOURCE_LIMITS.urlMax) {
    return {
      ok: false,
      error: `${fieldLabel} is too long (max ${RESOURCE_LIMITS.urlMax.toLocaleString()} characters).`,
    };
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        ok: false,
        error: `${fieldLabel} must start with http:// or https://.`,
      };
    }
    const normalized = parsed.toString();
    if (normalized.length > RESOURCE_LIMITS.urlMax) {
      return {
        ok: false,
        error: `${fieldLabel} is too long (max ${RESOURCE_LIMITS.urlMax.toLocaleString()} characters).`,
      };
    }
    return { ok: true, value: normalized };
  } catch {
    return {
      ok: false,
      error: `Please enter a valid ${fieldLabel} (including https://).`,
    };
  }
}

export function sanitizeResourceMeta(raw: unknown): ResourceMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (obj.kind === 'font_pairing') {
    const headingFont =
      typeof obj.headingFont === 'string'
        ? sanitizeFontFamily(obj.headingFont)
        : '';
    const bodyFont =
      typeof obj.bodyFont === 'string' ? sanitizeFontFamily(obj.bodyFont) : '';
    if (!headingFont && !bodyFont) return null;

    const rawSource =
      typeof obj.source === 'string' &&
      (FONT_SOURCES as readonly string[]).includes(obj.source)
        ? (obj.source as FontSource)
        : undefined;

    const stylesheetUrl =
      typeof obj.stylesheetUrl === 'string'
        ? normalizeFontStylesheetUrl(obj.stylesheetUrl, rawSource)
        : null;

    const inferredSource: FontSource | undefined =
      rawSource ??
      (stylesheetUrl?.includes('typekit.net')
        ? 'adobe'
        : stylesheetUrl?.includes('fontshare.com')
          ? 'fontshare'
          : stylesheetUrl?.includes('fonts.bunny.net')
            ? 'bunny'
            : stylesheetUrl
              ? 'custom'
              : undefined);

    const aesthetic =
      typeof obj.aesthetic === 'string'
        ? obj.aesthetic.trim().slice(0, RESOURCE_LIMITS.aestheticMax)
        : '';
    const sampleText =
      typeof obj.sampleText === 'string'
        ? obj.sampleText.trim().slice(0, RESOURCE_LIMITS.sampleTextMax)
        : '';

    return {
      kind: 'font_pairing',
      ...(inferredSource && inferredSource !== 'google'
        ? { source: inferredSource }
        : rawSource
          ? { source: rawSource }
          : {}),
      ...(stylesheetUrl ? { stylesheetUrl } : {}),
      headingFont: headingFont || bodyFont,
      bodyFont: bodyFont || headingFont,
      ...(aesthetic ? { aesthetic } : {}),
      ...(sampleText ? { sampleText } : {}),
    };
  }

  if (obj.kind === 'palette') {
    const colors = Array.isArray(obj.colors)
      ? normalizeHexColors(
          obj.colors.filter((c): c is string => typeof c === 'string')
        )
      : typeof obj.colors === 'string'
        ? normalizeHexColors(obj.colors)
        : [];
    if (colors.length < 2) return null;
    return {
      kind: 'palette',
      colors,
    };
  }

  if (obj.kind === 'component') {
    const framework =
      typeof obj.framework === 'string' && obj.framework.trim()
        ? obj.framework.trim().slice(0, RESOURCE_LIMITS.frameworkMax)
        : 'Tailwind';
    return {
      kind: 'component',
      framework,
    };
  }

  return null;
}

export function validateResourcePayload(
  raw: unknown
): { ok: true; data: ValidatedResourcePayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid request body.' };
  }

  const body = raw as Record<string, unknown>;

  let itemType =
    typeof body.itemType === 'string' &&
    (ITEM_TYPES as readonly string[]).includes(body.itemType)
      ? (body.itemType as ResourceItemType)
      : null;
  if (!itemType) {
    return { ok: false, error: 'Item type must be link, repo, prompt, or note.' };
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > RESOURCE_LIMITS.titleMax) {
    return {
      ok: false,
      error: `Title is required (max ${RESOURCE_LIMITS.titleMax} characters).`,
    };
  }

  const description =
    typeof body.description === 'string' ? body.description.trim() : '';
  if (!description || description.length > RESOURCE_LIMITS.descriptionMax) {
    return {
      ok: false,
      error: `Description is required (max ${RESOURCE_LIMITS.descriptionMax} characters).`,
    };
  }

  const category =
    typeof body.category === 'string' &&
    (CATEGORIES as readonly string[]).includes(body.category)
      ? (body.category as ResourceCategory)
      : null;
  if (!category) {
    return { ok: false, error: 'Please select a valid category.' };
  }

  const pricing =
    typeof body.pricing === 'string' &&
    (PRICING_OPTIONS as readonly string[]).includes(body.pricing)
      ? (body.pricing as ResourcePricing)
      : 'Free';

  let tags: string[] = [];
  if (Array.isArray(body.tags)) {
    tags = normalizeTags(
      body.tags.filter((t): t is string => typeof t === 'string'),
      RESOURCE_LIMITS.tagMaxCount
    );
  } else if (typeof body.tags === 'string') {
    tags = normalizeTags(body.tags, RESOURCE_LIMITS.tagMaxCount);
  }

  const checkedUrl = validateHttpUrl(body.url, 'URL');
  if (checkedUrl.ok === false) return checkedUrl;
  let url = checkedUrl.value;

  const checkedRepoUrl = validateHttpUrl(body.repoUrl, 'GitHub repository URL');
  if (checkedRepoUrl.ok === false) return checkedRepoUrl;
  let repoUrl = checkedRepoUrl.value;

  const meta = sanitizeResourceMeta(body.meta);

  // Deduplicate identical url and repoUrl values before resolving canonical item types.
  if (url && repoUrl && normalizeUrlForCompare(url) === normalizeUrlForCompare(repoUrl)) {
    url = null;
  }

  // Promote standalone GitHub repositories submitted as standard "link" resources into "repo".
  if (itemType === 'link' && !meta) {
    if (url && isGithubRepoUrl(url) && !repoUrl) {
      itemType = 'repo';
      repoUrl = url;
      url = null;
    } else if (!url && repoUrl) {
      itemType = 'repo';
    }
  }

  // On rich non-link resources (notes/prompts/fonts/palettes/components), route standalone GitHub links to repoUrl.
  if ((itemType === 'note' || itemType === 'prompt' || meta !== null) && url && !repoUrl && isGithubRepoUrl(url)) {
    repoUrl = url;
    url = null;
  }

  // For standalone repositories, accept either repoUrl or url and normalize cleanly into repoUrl.
  if (itemType === 'repo') {
    if (!repoUrl && url) {
      repoUrl = url;
      url = null;
    }
    if (!repoUrl && !url) {
      return {
        ok: false,
        error: 'A GitHub repository URL is required for repository entries.',
      };
    }
  }

  if (itemType === 'link' && !url) {
    return { ok: false, error: 'A valid URL is required for link resources.' };
  }

  const rawContent = typeof body.content === 'string' ? body.content.trim() : '';
  if (rawContent.length > RESOURCE_LIMITS.contentMax) {
    return {
      ok: false,
      error: `Content is too long (max ${RESOURCE_LIMITS.contentMax.toLocaleString()} characters).`,
    };
  }
  const content = rawContent ? rawContent : null;

  if (itemType === 'prompt' && !content) {
    return { ok: false, error: 'Prompt text is required for prompt resources.' };
  }

  if (meta?.kind === 'component' && !content && !url && !repoUrl) {
    return {
      ok: false,
      error: 'Add component code or a reference link for component entries.',
    };
  }

  const isPublic = typeof body.isPublic === 'boolean' ? body.isPublic : true;

  return {
    ok: true,
    data: {
      itemType,
      title,
      description,
      category,
      pricing,
      tags,
      url,
      repoUrl,
      content,
      meta,
      isPublic,
    },
  };
}

export interface ValidatedQuickResourcePatch {
  isPublic?: boolean;
  category?: ResourceCategory;
  pricing?: ResourcePricing;
  usageCount?: number;
  lastUsedAt?: null;
}

export type ValidatedBulkAction =
  | { action: 'set_visibility'; ids: number[]; isPublic: boolean }
  | { action: 'set_category'; ids: number[]; category: ResourceCategory }
  | { action: 'set_pricing'; ids: number[]; pricing: ResourcePricing }
  | { action: 'reset_usage'; ids: number[] }
  | { action: 'delete'; ids: number[] };

export const BULK_ACTION_MAX_IDS = 200;

/**
 * Validates partial inline edits from the /admin database console against strict allowlists.
 */
export function validateQuickResourcePatch(
  raw: unknown
): { ok: true; data: ValidatedQuickResourcePatch } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid quick-edit request body.' };
  }

  const body = raw as Record<string, unknown>;
  const patch: ValidatedQuickResourcePatch = {};
  let hasField = false;

  if ('isPublic' in body) {
    if (typeof body.isPublic !== 'boolean') {
      return { ok: false, error: 'Visibility must be true or false.' };
    }
    patch.isPublic = body.isPublic;
    hasField = true;
  }

  if ('category' in body) {
    if (
      typeof body.category !== 'string' ||
      !(CATEGORIES as readonly string[]).includes(body.category)
    ) {
      return { ok: false, error: 'Please select a valid category.' };
    }
    patch.category = body.category as ResourceCategory;
    hasField = true;
  }

  if ('pricing' in body) {
    if (
      typeof body.pricing !== 'string' ||
      !(PRICING_OPTIONS as readonly string[]).includes(body.pricing)
    ) {
      return { ok: false, error: 'Please select a valid pricing tier.' };
    }
    patch.pricing = body.pricing as ResourcePricing;
    hasField = true;
  }

  if (body.resetUsage === true) {
    patch.usageCount = 0;
    patch.lastUsedAt = null;
    hasField = true;
  }

  if (!hasField) {
    return { ok: false, error: 'No valid update fields provided.' };
  }

  return { ok: true, data: patch };
}

/**
 * Validates admin bulk database operations (visibility toggle, category move, pricing update, usage reset, delete).
 */
export function validateBulkResourceAction(
  raw: unknown
): { ok: true; data: ValidatedBulkAction } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid bulk request body.' };
  }

  const body = raw as Record<string, unknown>;
  if (!Array.isArray(body.ids) || body.ids.length === 0) {
    return { ok: false, error: 'Select at least one resource.' };
  }

  const allValidIds = body.ids.every(
    (id): id is number =>
      typeof id === 'number' && Number.isInteger(id) && id > 0
  );
  if (!allValidIds) {
    return { ok: false, error: 'All selected resource IDs must be positive integers.' };
  }

  const uniqueIds = Array.from(new Set(body.ids));

  if (uniqueIds.length > BULK_ACTION_MAX_IDS) {
    return {
      ok: false,
      error: `Bulk actions are limited to ${BULK_ACTION_MAX_IDS} resources at a time.`,
    };
  }

  switch (body.action) {
    case 'set_visibility': {
      if (typeof body.isPublic !== 'boolean') {
        return { ok: false, error: 'Visibility must be true or false.' };
      }
      return {
        ok: true,
        data: { action: 'set_visibility', ids: uniqueIds, isPublic: body.isPublic },
      };
    }
    case 'set_category': {
      if (
        typeof body.category !== 'string' ||
        !(CATEGORIES as readonly string[]).includes(body.category)
      ) {
        return { ok: false, error: 'Please select a valid category.' };
      }
      return {
        ok: true,
        data: {
          action: 'set_category',
          ids: uniqueIds,
          category: body.category as ResourceCategory,
        },
      };
    }
    case 'set_pricing': {
      if (
        typeof body.pricing !== 'string' ||
        !(PRICING_OPTIONS as readonly string[]).includes(body.pricing)
      ) {
        return { ok: false, error: 'Please select a valid pricing tier.' };
      }
      return {
        ok: true,
        data: {
          action: 'set_pricing',
          ids: uniqueIds,
          pricing: body.pricing as ResourcePricing,
        },
      };
    }
    case 'reset_usage': {
      return {
        ok: true,
        data: { action: 'reset_usage', ids: uniqueIds },
      };
    }
    case 'delete': {
      return {
        ok: true,
        data: { action: 'delete', ids: uniqueIds },
      };
    }
    default:
      return { ok: false, error: 'Unsupported bulk action.' };
  }
}

import type { FontPairingMeta, FontSource } from '../shared/constants.ts';
import {
  normalizeFontStylesheetUrl,
  sanitizeFontFamily,
} from '../shared/validation.ts';

const requestedFamiliesBySource: Record<'google' | 'fontshare' | 'bunny', Set<string>> = {
  google: new Set<string>(),
  fontshare: new Set<string>(),
  bunny: new Set<string>(),
};

const pendingFamiliesBySource: Record<'google' | 'fontshare' | 'bunny', string[]> = {
  google: [],
  fontshare: [],
  bunny: [],
};

const injectedStylesheetUrls = new Set<string>();
let flushScheduled = false;

function injectStylesheet(href: string) {
  if (typeof document === 'undefined' || injectedStylesheetUrls.has(href)) return;
  injectedStylesheetUrls.add(href);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.crossOrigin = 'anonymous';
  link.href = href;
  document.head.appendChild(link);
}

function flushFontRequests() {
  flushScheduled = false;
  if (typeof document === 'undefined') return;

  if (pendingFamiliesBySource.google.length > 0) {
    const batch = pendingFamiliesBySource.google.splice(0);
    const familyQuery = batch
      .map((name) => `family=${encodeURIComponent(name)}:wght@400;500;600;700`)
      .join('&');
    injectStylesheet(`https://fonts.googleapis.com/css2?${familyQuery}&display=swap`);
  }

  if (pendingFamiliesBySource.bunny.length > 0) {
    const batch = pendingFamiliesBySource.bunny.splice(0);
    const familyQuery = batch
      .map((name) => `${encodeURIComponent(name)}:400,500,600,700`)
      .join('|');
    injectStylesheet(`https://fonts.bunny.net/css?family=${familyQuery}&display=swap`);
  }

  if (pendingFamiliesBySource.fontshare.length > 0) {
    const batch = pendingFamiliesBySource.fontshare.splice(0);
    const familyQuery = batch
      .map(
        (name) =>
          `f[]=${encodeURIComponent(name.toLowerCase().replace(/\s+/g, '-'))}@400,500,600,700`
      )
      .join('&');
    injectStylesheet(`https://api.fontshare.com/v2/css?${familyQuery}&display=swap`);
  }
}

function enqueueFamilies(
  source: 'google' | 'fontshare' | 'bunny',
  families: Array<string | undefined | null>
) {
  if (typeof document === 'undefined') return;
  let added = false;
  const seen = requestedFamiliesBySource[source];
  const queue = pendingFamiliesBySource[source];

  for (const raw of families) {
    if (!raw) continue;
    const clean = sanitizeFontFamily(raw);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (key === 'allo' || key === 'jetbrains mono' || seen.has(key)) {
      continue;
    }
    seen.add(key);
    queue.push(clean);
    added = true;
  }

  if (added && !flushScheduled) {
    flushScheduled = true;
    queueMicrotask(flushFontRequests);
  }
}

/**
 * Dynamically injects sanitized, batched Google Fonts stylesheet tags.
 */
export function loadGoogleFonts(families: Array<string | undefined | null>) {
  enqueueFamilies('google', families);
}

/**
 * Loads web fonts from Google Fonts, Adobe Fonts (Typekit stylesheet/kit ID),
 * Fontshare, Bunny Fonts, or an allowlisted custom HTTPS foundry stylesheet.
 */
export function loadFontPairing(
  meta: Pick<FontPairingMeta, 'source' | 'stylesheetUrl' | 'headingFont' | 'bodyFont'>
) {
  if (typeof document === 'undefined') return;
  const source: FontSource = meta.source ?? 'google';
  const safeStylesheet = normalizeFontStylesheetUrl(meta.stylesheetUrl, source);

  if (safeStylesheet) {
    injectStylesheet(safeStylesheet);
    if (source === 'adobe' || source === 'custom') {
      return;
    }
  }

  if (source === 'fontshare' || source === 'bunny' || source === 'google') {
    enqueueFamilies(source, [meta.headingFont, meta.bodyFont]);
  }
}

export const FONT_SOURCE_LABELS: Record<FontSource, string> = {
  google: 'Google Fonts',
  adobe: 'Adobe Fonts',
  fontshare: 'Fontshare',
  bunny: 'Bunny Fonts',
  custom: 'Custom CSS',
};

export function getFontSourceInfo(meta: FontPairingMeta): {
  source: FontSource;
  sourceLabel: string;
  actionLabel: string;
  browseUrl: string;
} {
  const source: FontSource = meta.source ?? 'google';
  const query = sanitizeFontFamily(meta.headingFont) || sanitizeFontFamily(meta.bodyFont);

  if (source === 'adobe') {
    return {
      source,
      sourceLabel: FONT_SOURCE_LABELS.adobe,
      actionLabel: 'Inspect on Adobe Fonts',
      browseUrl: `https://fonts.adobe.com/search?query=${encodeURIComponent(query)}`,
    };
  }
  if (source === 'fontshare') {
    return {
      source,
      sourceLabel: FONT_SOURCE_LABELS.fontshare,
      actionLabel: 'Inspect on Fontshare',
      browseUrl: 'https://www.fontshare.com/',
    };
  }
  if (source === 'bunny') {
    return {
      source,
      sourceLabel: FONT_SOURCE_LABELS.bunny,
      actionLabel: 'Inspect on Bunny Fonts',
      browseUrl: `https://fonts.bunny.net/?query=${encodeURIComponent(query)}`,
    };
  }
  if (source === 'custom') {
    return {
      source,
      sourceLabel: FONT_SOURCE_LABELS.custom,
      actionLabel: 'Open font stylesheet',
      browseUrl:
        normalizeFontStylesheetUrl(meta.stylesheetUrl, source) ??
        `https://fonts.google.com/?query=${encodeURIComponent(query)}`,
    };
  }
  return {
    source: 'google',
    sourceLabel: FONT_SOURCE_LABELS.google,
    actionLabel: 'Inspect on Google Fonts',
    browseUrl: `https://fonts.google.com/?query=${encodeURIComponent(query)}`,
  };
}

export function getGoogleFontsBrowseUrl(
  headingFont: string,
  bodyFont: string
): string {
  const query = sanitizeFontFamily(headingFont) || sanitizeFontFamily(bodyFont);
  return `https://fonts.google.com/?query=${encodeURIComponent(query)}`;
}

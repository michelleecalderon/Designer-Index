import { useEffect, useState } from 'react';
import {
  Code2,
  FileText,
  Github,
  Globe,
  Palette,
  Sparkles,
  Type,
} from 'lucide-react';
import type { ResourceItem } from '../shared/constants.ts';
import {
  getFaviconUrl,
  getHostname,
  getRepoDisplayLabel,
  resolveResourceCornerSlots,
  type ResourceIdentifierKind,
} from '../utils/url.ts';

const TYPE_IDENTIFIER_LABELS: Record<ResourceIdentifierKind, string> = {
  font_pairing: 'Font pairing',
  palette: 'Color palette',
  component: 'UI component',
  prompt: 'Prompt',
  note: 'Note',
};

export function ResourceTypeGlyph({
  typeKind,
  className = 'w-3.5 h-3.5',
}: {
  typeKind: ResourceIdentifierKind;
  className?: string;
}) {
  switch (typeKind) {
    case 'font_pairing':
      return <Type className={className} aria-hidden="true" />;
    case 'palette':
      return <Palette className={className} aria-hidden="true" />;
    case 'component':
      return <Code2 className={className} aria-hidden="true" />;
    case 'prompt':
      return <Sparkles className={className} aria-hidden="true" />;
    case 'note':
      return <FileText className={className} aria-hidden="true" />;
  }
}

export function getTypeIdentifierLabel(typeKind: ResourceIdentifierKind): string {
  return TYPE_IDENTIFIER_LABELS[typeKind];
}

export function ResourceSiteFavicon({
  url,
  imgClassName = 'w-4 h-4 object-contain rounded-[2px] dark:bg-slate-200/95 dark:p-[2px] dark:rounded-[4px]',
  fallbackClassName = 'w-3.5 h-3.5',
}: {
  url: string;
  imgClassName?: string;
  fallbackClassName?: string;
}) {
  const [failed, setFailed] = useState(false);
  const faviconUrl = getFaviconUrl(url);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (faviconUrl && !failed) {
    return (
      <img
        src={faviconUrl}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={imgClassName}
      />
    );
  }

  return <Globe className={fallbackClassName} aria-hidden="true" />;
}

interface ResourceCornerBarProps {
  item: ResourceItem;
  compact?: boolean;
  tabIndex?: number;
  onTrackVisit?: (item: ResourceItem) => void;
}

/**
 * Renders the unified top-left and top-right card corner slots:
 * - Website / dual-link: clickable website favicon at top-left; optional GitHub link at top-right.
 * - Repo-only: clickable GitHub logo at top-left only; top-right stays empty.
 * - Non-link primary (font, palette, component, prompt, note):
 *   type identifier icon at top-left; optional GitHub and/or small favicon link at top-right.
 */
export function ResourceCornerBar({
  item,
  compact = false,
  tabIndex,
  onTrackVisit,
}: ResourceCornerBarProps) {
  const corners = resolveResourceCornerSlots(item);
  const leftFaviconHost =
    corners.left.kind === 'favicon' ? getHostname(corners.left.href) : null;
  const rightFaviconHost = corners.rightFaviconHref
    ? getHostname(corners.rightFaviconHref)
    : null;
  const repoLabel = corners.safeRepoHref
    ? getRepoDisplayLabel(corners.safeRepoHref)
    : null;

  return (
    <div className="flex items-center justify-between gap-2 min-h-[28px]">
      <div className="flex items-center shrink-0">
        {corners.left.kind === 'favicon' && (
          <a
            href={corners.left.href}
            target="_blank"
            rel="noopener noreferrer"
            tabIndex={tabIndex}
            onClick={(e) => {
              e.stopPropagation();
              onTrackVisit?.(item);
            }}
            aria-label={`Visit ${item.title} website`}
            title={leftFaviconHost ? `Visit ${leftFaviconHost}` : corners.left.href}
            className="pointer-events-auto motion-press w-7 h-7 inline-flex items-center justify-center text-ink-muted hover:text-ink bg-raised/55 hover:bg-raised border border-hairline/70 hover:border-hairline-strong rounded-[8px]"
          >
            <ResourceSiteFavicon url={corners.left.href} />
          </a>
        )}

        {corners.left.kind === 'repo' && (
          <a
            href={corners.left.href}
            target="_blank"
            rel="noopener noreferrer"
            tabIndex={tabIndex}
            onClick={(e) => {
              e.stopPropagation();
              onTrackVisit?.(item);
            }}
            aria-label={`Open GitHub repository for ${item.title}`}
            title={repoLabel ? `GitHub · ${repoLabel}` : 'Open GitHub repository'}
            className="pointer-events-auto motion-press w-7 h-7 inline-flex items-center justify-center text-ink-secondary hover:text-ink bg-raised/55 hover:bg-raised border border-hairline/70 hover:border-hairline-strong rounded-[8px]"
          >
            <Github className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        )}

        {corners.left.kind === 'type' && (
          <span
            title={getTypeIdentifierLabel(corners.left.typeKind)}
            aria-hidden="true"
            className="w-7 h-7 inline-flex items-center justify-center text-ink-muted bg-raised/45 border border-hairline/60 rounded-[8px]"
          >
            <ResourceTypeGlyph typeKind={corners.left.typeKind} />
          </span>
        )}
      </div>

      {(corners.rightRepoHref || corners.rightFaviconHref) && (
        <div className="flex items-center gap-1 shrink-0">
          {corners.rightRepoHref && (
            <a
              href={corners.rightRepoHref}
              target="_blank"
              rel="noopener noreferrer"
              tabIndex={tabIndex}
              onClick={(e) => {
                e.stopPropagation();
                onTrackVisit?.(item);
              }}
              aria-label={`Open GitHub repository for ${item.title}`}
              title={repoLabel ? `GitHub · ${repoLabel}` : 'Open GitHub repository'}
              className={
                compact
                  ? 'pointer-events-auto motion-press w-7 h-7 inline-flex items-center justify-center text-ink-secondary hover:text-ink bg-raised/55 hover:bg-raised border border-hairline/70 hover:border-hairline-strong rounded-[8px]'
                  : 'pointer-events-auto motion-press pad-btn-xs h-7 inline-flex items-center gap-1 text-[11px] text-ink-secondary hover:text-ink bg-raised/45 hover:bg-raised border border-hairline/60 hover:border-hairline-strong rounded-[8px]'
              }
            >
              <Github className="w-3.5 h-3.5" aria-hidden="true" />
              {!compact && <span className="hidden sm:inline">GitHub</span>}
            </a>
          )}

          {corners.rightFaviconHref && (
            <a
              href={corners.rightFaviconHref}
              target="_blank"
              rel="noopener noreferrer"
              tabIndex={tabIndex}
              onClick={(e) => {
                e.stopPropagation();
                onTrackVisit?.(item);
              }}
              aria-label={`Visit ${item.title} website`}
              title={
                rightFaviconHost
                  ? `Visit ${rightFaviconHost}`
                  : corners.rightFaviconHref
              }
              className="pointer-events-auto motion-press w-7 h-7 inline-flex items-center justify-center text-ink-muted hover:text-ink bg-raised/55 hover:bg-raised border border-hairline/70 hover:border-hairline-strong rounded-[8px]"
            >
              <ResourceSiteFavicon url={corners.rightFaviconHref} />
            </a>
          )}
        </div>
      )}
    </div>
  );
}

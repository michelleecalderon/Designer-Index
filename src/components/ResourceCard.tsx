import { useEffect, useState, type MouseEvent } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Github,
  Globe,
  Lock,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { ResourceItem } from '../shared/constants.ts';
import { getCategoryAccent, getPricingTheme } from '../shared/theme.ts';
import { loadGoogleFonts } from '../utils/fonts.ts';
import {
  getFaviconUrl,
  getHostname,
  getRepoDisplayLabel,
  getSafeHref,
} from '../utils/url.ts';

interface ResourceCardProps {
  item: ResourceItem;
  index?: number;
  isAdmin?: boolean;
  isCategoryHighlighted?: boolean;
  selectedTag?: string | null;
  onTagClick?: (tag: string) => void;
  onInspect?: (item: ResourceItem) => void;
  onEdit?: (item: ResourceItem) => void;
  onDelete?: (id: number) => Promise<void>;
}

/**
 * Editorial archive entry card with natural height per resource type, text clamping,
 * pure mono archive index labels (no decorative line-by-line icons), unboxed actions,
 * and clean wrapping metadata so tags never clip mid-word.
 */
export function ResourceCard({
  item,
  index = 0,
  isAdmin = false,
  isCategoryHighlighted = false,
  selectedTag = null,
  onTagClick,
  onInspect,
  onEdit,
  onDelete,
}: ResourceCardProps) {
  const [faviconFailed, setFaviconFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const safeHref = getSafeHref(item.url);
  const safeRepoHref = getSafeHref(item.repoUrl);
  const hostname = getHostname(item.url);
  const repoLabel = getRepoDisplayLabel(item.repoUrl);
  const faviconUrl = getFaviconUrl(item.url);
  const pricingTheme = getPricingTheme(item.pricing);
  const categoryAccent = isCategoryHighlighted
    ? getCategoryAccent(item.category)
    : null;
  const archiveIndex = String(index + 1).padStart(2, '0');

  const surfaceClasses = categoryAccent
    ? categoryAccent.cardSurface
    : 'bg-card border-hairline hover:border-hairline-strong';

  const fontMeta = item.meta?.kind === 'font_pairing' ? item.meta : null;
  const paletteMeta = item.meta?.kind === 'palette' ? item.meta : null;
  const componentMeta = item.meta?.kind === 'component' ? item.meta : null;

  useEffect(() => {
    if (fontMeta) {
      loadGoogleFonts([fontMeta.headingFont, fontMeta.bodyFont]);
    }
  }, [fontMeta]);

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
  };

  const handleCopyContent = async (e: MouseEvent) => {
    e.stopPropagation();
    if (!item.content) return;
    await copyText(item.content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyHex = async (e: MouseEvent, hex: string) => {
    e.stopPropagation();
    await copyText(hex);
    setCopiedHex(hex);
    window.setTimeout(() => {
      setCopiedHex((prev) => (prev === hex ? null : prev));
    }, 1600);
  };

  const handleConfirmDelete = async (e: MouseEvent) => {
    e.stopPropagation();
    if (!onDelete) return;
    setDeleting(true);
    try {
      await onDelete(item.id);
    } finally {
      setDeleting(false);
      setConfirmingDelete(false);
    }
  };

  const renderRepoTextLink = () =>
    safeRepoHref ? (
      <a
        href={safeRepoHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        aria-label={`Open GitHub repository for ${item.title}`}
        title={repoLabel ? `GitHub: ${repoLabel}` : 'Open GitHub repository'}
        className="motion-press inline-flex items-center gap-1 text-xs font-mono text-ink-muted hover:text-ink transition-colors whitespace-nowrap shrink-0"
      >
        <Github className="w-3.5 h-3.5" aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">Repo</span>
      </a>
    ) : null;

  const renderInspectTrigger = (label = 'Inspect') => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onInspect?.(item);
      }}
      aria-label={`${label} ${item.title}`}
      className="motion-press inline-flex items-center gap-0.5 text-xs font-medium text-ink-secondary hover:text-ink hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
    >
      <span>{label}</span>
      <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
    </button>
  );

  // Unboxed wrapping metadata footer shared across all archive cards
  const renderMetadata = () => (
    <div className="pt-3 border-t border-hairline flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs text-ink-muted">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
        {!item.isPublic && (
          <>
            <span className="inline-flex items-center gap-1 font-medium text-ink shrink-0">
              <Lock className="w-3 h-3" aria-hidden="true" />
              <span>Private</span>
            </span>
            <span aria-hidden="true">·</span>
          </>
        )}

        <span
          className={`shrink-0 ${
            categoryAccent ? categoryAccent.cardCategoryText : 'text-ink-secondary'
          }`}
        >
          {item.category}
        </span>

        {item.pricing && item.pricing !== 'N/A' && (
          <>
            <span aria-hidden="true">·</span>
            <span
              className={`shrink-0 ${
                pricingTheme ? pricingTheme.text : 'text-ink-muted'
              }`}
            >
              {item.pricing}
            </span>
          </>
        )}

        {item.tags.length > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              {item.tags.map((tag) => {
                const isSelected = selectedTag === tag;
                return onTagClick ? (
                  <button
                    key={tag}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTagClick(tag);
                    }}
                    className={`hover:text-ink transition-colors cursor-pointer shrink-0 rounded-[2px] ${
                      isSelected
                        ? 'text-ink font-medium underline underline-offset-4'
                        : 'text-ink-muted'
                    }`}
                  >
                    #{tag}
                  </button>
                ) : (
                  <span key={tag} className="shrink-0">
                    #{tag}
                  </span>
                );
              })}
            </span>
          </>
        )}
      </div>

      {isAdmin && (
        <div
          className="flex items-center gap-2 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {confirmingDelete ? (
            <>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="text-xs font-medium text-danger hover:underline underline-offset-4 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {deleting ? 'Deleting…' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmingDelete(false);
                }}
                className="text-xs text-ink-muted hover:text-ink cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit?.(item);
                }}
                aria-label={`Edit ${item.title}`}
                className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
              >
                <Pencil className="w-3 h-3" aria-hidden="true" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmingDelete(true);
                }}
                aria-label={`Delete ${item.title}`}
                className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-danger transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                <span>Delete</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );

  // 1. Live Font Pairing Card (ruled specimen sheet)
  if (fontMeta) {
    return (
      <article
        onClick={() => onInspect?.(item)}
        className={`motion-card group border rounded-[4px] p-5 flex flex-col justify-between gap-4 cursor-pointer ${surfaceClasses}`}
      >
        <div className="min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted min-w-0 truncate">
              <span className="tabular-nums shrink-0">{archiveIndex}</span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0">Type</span>
              {fontMeta.aesthetic && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="normal-case tracking-normal truncate">
                    {fontMeta.aesthetic}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {renderRepoTextLink()}
              {renderInspectTrigger('Specimen')}
            </div>
          </div>

          <h3 className="font-display text-[17px] font-semibold text-ink leading-snug group-hover:underline underline-offset-4 decoration-ink-muted">
            {item.title}
          </h3>

          <div className="py-2.5 border-y border-hairline">
            <p
              style={{
                fontFamily: `"${fontMeta.headingFont}", var(--font-display)`,
              }}
              className="text-[20px] font-semibold text-ink truncate leading-snug"
            >
              Aa · {fontMeta.headingFont}
            </p>
            <p
              style={{
                fontFamily: `"${fontMeta.bodyFont}", var(--font-sans)`,
              }}
              className="mt-1 text-xs text-ink-secondary line-clamp-2 leading-relaxed"
            >
              {fontMeta.sampleText ||
                `Paired with ${fontMeta.bodyFont} for clean, balanced editorial prose.`}
            </p>
          </div>

          <p className="text-[13px] text-ink-secondary leading-relaxed line-clamp-2">
            {item.description}
          </p>
        </div>

        {renderMetadata()}
      </article>
    );
  }

  // 2. Color Palette Card (unboxed architectural swatch strip)
  if (paletteMeta) {
    return (
      <article
        onClick={() => onInspect?.(item)}
        className={`motion-card group border rounded-[4px] p-5 flex flex-col justify-between gap-4 cursor-pointer ${surfaceClasses}`}
      >
        <div className="min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
              <span className="tabular-nums">{archiveIndex}</span>
              <span aria-hidden="true">·</span>
              <span>Palette</span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {renderRepoTextLink()}
              {renderInspectTrigger('Inspect')}
            </div>
          </div>

          <h3 className="font-display text-[17px] font-semibold text-ink leading-snug group-hover:underline underline-offset-4 decoration-ink-muted">
            {item.title}
          </h3>

          <p className="text-[13px] text-ink-secondary leading-relaxed line-clamp-2">
            {item.description}
          </p>

          <div className="pt-2.5 border-t border-hairline flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
              {paletteMeta.colors.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={(e) => handleCopyHex(e, hex)}
                  aria-label={`Copy color ${hex}`}
                  title={`Click to copy ${hex}`}
                  style={{ backgroundColor: hex }}
                  className="w-7 h-7 rounded-full border border-ink/15 transition-transform duration-150 hover:scale-110 shrink-0 cursor-pointer"
                />
              ))}
            </div>
            <span
              aria-live="polite"
              className="text-[11px] font-mono text-ink-muted whitespace-nowrap shrink-0 tabular-nums"
            >
              {copiedHex
                ? `Copied ${copiedHex}`
                : `${paletteMeta.colors.length} swatches`}
            </span>
          </div>
        </div>

        {renderMetadata()}
      </article>
    );
  }

  // 3. Reusable UI Component Card
  if (componentMeta) {
    return (
      <article
        onClick={() => onInspect?.(item)}
        className={`motion-card group border rounded-[4px] p-5 flex flex-col justify-between gap-4 cursor-pointer ${surfaceClasses}`}
      >
        <div className="min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted min-w-0 truncate">
              <span className="tabular-nums shrink-0">{archiveIndex}</span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0">Component</span>
              <span aria-hidden="true">·</span>
              <span className="normal-case tracking-normal truncate">
                {componentMeta.framework}
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {renderRepoTextLink()}
              {item.content && (
                <button
                  type="button"
                  onClick={handleCopyContent}
                  className="motion-press inline-flex items-center gap-1 text-xs font-medium text-ink hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
                  aria-live="polite"
                >
                  {copied ? (
                    <>
                      <Check className="w-3 h-3" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              )}
              {renderInspectTrigger('View')}
            </div>
          </div>

          <h3 className="font-display text-[17px] font-semibold text-ink leading-snug group-hover:underline underline-offset-4 decoration-ink-muted">
            {item.title}
          </h3>

          <p className="text-[13px] text-ink-secondary leading-relaxed line-clamp-2">
            {item.description}
          </p>

          {item.content ? (
            <div className="pt-2.5 border-t border-hairline bg-raised/40 px-3 py-2 font-mono text-[12px] leading-snug text-ink-secondary line-clamp-3">
              {item.content}
            </div>
          ) : safeHref ? (
            <div>
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 text-xs font-medium text-ink hover:underline underline-offset-4 decoration-ink-muted"
              >
                <span>{hostname ?? 'Open component reference'}</span>
                <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
              </a>
            </div>
          ) : null}
        </div>

        {renderMetadata()}
      </article>
    );
  }

  // 4. Standalone GitHub Repository Card
  if (item.itemType === 'repo') {
    const primaryRepoHref = safeRepoHref ?? safeHref;
    return (
      <article
        className={`motion-card group border rounded-[4px] p-5 flex flex-col justify-between gap-4 ${surfaceClasses}`}
      >
        <div className="min-w-0 space-y-2.5">
          <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
            <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
              <span className="tabular-nums shrink-0">{archiveIndex}</span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0">Repo</span>
              {(repoLabel || hostname) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="normal-case tracking-normal truncate">
                    {repoLabel ?? hostname}
                  </span>
                </>
              )}
            </span>

            {safeHref && safeRepoHref && (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open website for ${item.title}`}
                title={`Website: ${hostname ?? safeHref}`}
                className="motion-press inline-flex items-center gap-1 text-xs font-mono text-ink-muted hover:text-ink shrink-0"
              >
                <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">Site</span>
              </a>
            )}
          </div>

          <div className="flex items-start gap-2.5 min-w-0">
            <Github
              className="w-4 h-4 text-ink shrink-0 mt-1"
              aria-hidden="true"
            />

            <div className="min-w-0">
              {primaryRepoHref ? (
                <a
                  href={primaryRepoHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-display text-[17px] font-semibold text-ink leading-snug group-hover:underline underline-offset-4 decoration-ink-muted rounded-[2px] max-w-full"
                >
                  <span className="truncate">{item.title}</span>
                  <ArrowUpRight
                    className="w-3.5 h-3.5 text-ink-muted group-hover:text-ink group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform duration-150 shrink-0"
                    aria-hidden="true"
                  />
                </a>
              ) : (
                <h3 className="font-display text-[17px] font-semibold text-ink leading-snug truncate">
                  {item.title}
                </h3>
              )}

              <p className="mt-1.5 text-[13px] text-ink-secondary leading-relaxed line-clamp-3">
                {item.description}
              </p>
            </div>
          </div>
        </div>

        {renderMetadata()}
      </article>
    );
  }

  // 5. Standard Website / Skill Link Card
  if (item.itemType === 'link') {
    return (
      <article
        className={`motion-card group border rounded-[4px] p-5 flex flex-col justify-between gap-4 ${surfaceClasses}`}
      >
        <div className="min-w-0 space-y-2.5">
          <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
            <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
              <span className="tabular-nums shrink-0">{archiveIndex}</span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0">Link</span>
              {hostname && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="normal-case tracking-normal truncate">
                    {hostname}
                  </span>
                </>
              )}
            </span>

            {renderRepoTextLink()}
          </div>

          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-5 h-5 rounded-[2px] flex items-center justify-center shrink-0 overflow-hidden mt-0.5">
              {faviconUrl && !faviconFailed ? (
                <img
                  src={faviconUrl}
                  alt={`${item.title} icon`}
                  referrerPolicy="no-referrer"
                  onError={() => setFaviconFailed(true)}
                  className="w-4 h-4 object-contain"
                />
              ) : (
                <span className="text-[11px] font-mono font-semibold text-ink-secondary uppercase">
                  {item.title.slice(0, 1)}
                </span>
              )}
            </div>

            <div className="min-w-0">
              {safeHref ? (
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-display text-[17px] font-semibold text-ink leading-snug group-hover:underline underline-offset-4 decoration-ink-muted rounded-[2px] max-w-full"
                >
                  <span className="truncate">{item.title}</span>
                  <ArrowUpRight
                    className="w-3.5 h-3.5 text-ink-muted group-hover:text-ink group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform duration-150 shrink-0"
                    aria-hidden="true"
                  />
                </a>
              ) : (
                <h3 className="font-display text-[17px] font-semibold text-ink leading-snug truncate">
                  {item.title}
                </h3>
              )}

              <p className="mt-1.5 text-[13px] text-ink-secondary leading-relaxed line-clamp-3">
                {item.description}
              </p>
            </div>
          </div>
        </div>

        {renderMetadata()}
      </article>
    );
  }

  // 6. Prompt Card
  if (item.itemType === 'prompt') {
    return (
      <article
        onClick={() => onInspect?.(item)}
        className={`motion-card group border rounded-[4px] p-5 flex flex-col justify-between gap-4 cursor-pointer ${surfaceClasses}`}
      >
        <div className="min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
              <span className="tabular-nums">{archiveIndex}</span>
              <span aria-hidden="true">·</span>
              <span>Prompt</span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {renderRepoTextLink()}
              <button
                type="button"
                onClick={handleCopyContent}
                disabled={!item.content}
                className="motion-press inline-flex items-center gap-1 text-xs font-medium text-ink hover:underline underline-offset-4 whitespace-nowrap cursor-pointer disabled:opacity-40"
                aria-live="polite"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              {renderInspectTrigger('View')}
            </div>
          </div>

          <h3 className="font-display text-[17px] font-semibold text-ink leading-snug group-hover:underline underline-offset-4 decoration-ink-muted">
            {item.title}
          </h3>

          <p className="text-[13px] text-ink-secondary leading-relaxed line-clamp-2">
            {item.description}
          </p>

          {item.content && (
            <div className="pt-2.5 border-t border-hairline bg-raised/40 px-3 py-2 font-mono text-[12px] leading-snug text-ink-secondary line-clamp-3">
              {item.content}
            </div>
          )}
        </div>

        {renderMetadata()}
      </article>
    );
  }

  // 7. Standard Note Card
  return (
    <article
      onClick={() => onInspect?.(item)}
      className={`motion-card group border rounded-[4px] p-5 flex flex-col justify-between gap-4 cursor-pointer ${surfaceClasses}`}
    >
      <div className="min-w-0 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
            <span className="tabular-nums">{archiveIndex}</span>
            <span aria-hidden="true">·</span>
            <span>Note</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {renderRepoTextLink()}
            {renderInspectTrigger('Read')}
          </div>
        </div>

        <h3 className="font-display text-[17px] font-semibold text-ink leading-snug group-hover:underline underline-offset-4 decoration-ink-muted">
          {item.title}
        </h3>

        <p className="text-[13px] text-ink-secondary leading-relaxed line-clamp-3">
          {item.description}
        </p>

        {(item.content || safeHref) && (
          <div className="pt-2.5 border-t border-hairline/70 flex items-center justify-between gap-3 text-xs text-ink-muted">
            {item.content ? (
              <span className="line-clamp-2 italic text-ink-secondary">
                {item.content}
              </span>
            ) : (
              <span />
            )}
            {safeHref && (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 font-medium text-ink hover:underline underline-offset-4 decoration-ink-muted shrink-0 whitespace-nowrap"
              >
                <span>{hostname ?? 'Reference'}</span>
                <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
          </div>
        )}
      </div>

      {renderMetadata()}
    </article>
  );
}

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  Check,
  Code2,
  Copy,
  FileText,
  Github,
  Globe,
  Lock,
  Palette,
  Pencil,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react';
import type { ResourceItem } from '../shared/constants.ts';
import { getCategoryAccent } from '../shared/theme.ts';
import { FONT_SOURCE_LABELS, loadFontPairing } from '../utils/fonts.ts';
import { triggerHaptic } from '../utils/haptics.ts';
import { getFaviconUrl, getHostname, getSafeHref } from '../utils/url.ts';

interface ResourceCardProps {
  item: ResourceItem;
  isAdmin?: boolean;
  isCategoryHighlighted?: boolean;
  selectedTag?: string | null;
  onTagClick?: (tag: string) => void;
  onInspect?: (item: ResourceItem, triggerEl?: HTMLElement | null) => void;
  onTrackVisit?: (item: ResourceItem) => void;
  onEdit?: (item: ResourceItem) => void;
  onDelete?: (id: number) => Promise<void>;
}

/**
 * Compact responsive Grid card:
 * - No tall min-height voids; cleanly fits 4-col desktop, 3-col tablet, 2-col / 1-col mobile
 * - Top-right website link uses the site's favicon (with Globe fallback)
 * - Color palette previews render compact circular swatches
 * - Supports Google Fonts, Adobe Fonts, Fontshare, Bunny Fonts, and allowlisted CSS pairings
 */
export function ResourceCard({
  item,
  isAdmin = false,
  isCategoryHighlighted = false,
  selectedTag = null,
  onTagClick,
  onInspect,
  onTrackVisit,
  onEdit,
  onDelete,
}: ResourceCardProps) {
  const [faviconFailed, setFaviconFailed] = useState(false);
  const [copiedContent, setCopiedContent] = useState(false);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const safeHref = getSafeHref(item.url);
  const safeRepoHref = getSafeHref(item.repoUrl);
  const hostname = getHostname(safeHref ?? safeRepoHref);
  const categoryAccent = getCategoryAccent(item.category);

  const fontMeta = item.meta?.kind === 'font_pairing' ? item.meta : null;
  const paletteMeta = item.meta?.kind === 'palette' ? item.meta : null;
  const componentMeta = item.meta?.kind === 'component' ? item.meta : null;

  const faviconUrl = safeHref ? getFaviconUrl(safeHref) : null;

  const copyContentTimerRef = useRef<number | null>(null);
  const copyHexTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setFaviconFailed(false);
  }, [item.url]);

  useEffect(() => {
    if (fontMeta) {
      loadFontPairing(fontMeta);
    }
  }, [fontMeta]);

  useEffect(() => {
    return () => {
      if (copyContentTimerRef.current !== null) {
        window.clearTimeout(copyContentTimerRef.current);
      }
      if (copyHexTimerRef.current !== null) {
        window.clearTimeout(copyHexTimerRef.current);
      }
    };
  }, []);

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

  const handleCopySnippet = async (e: MouseEvent) => {
    e.stopPropagation();
    if (!item.content) return;
    await copyText(item.content);
    triggerHaptic('success');
    setCopiedContent(true);
    if (copyContentTimerRef.current !== null) {
      window.clearTimeout(copyContentTimerRef.current);
    }
    copyContentTimerRef.current = window.setTimeout(() => setCopiedContent(false), 1800);
  };

  const handleCopySwatch = async (e: MouseEvent, hex: string) => {
    e.stopPropagation();
    await copyText(hex);
    triggerHaptic('success');
    setCopiedHex(hex);
    if (copyHexTimerRef.current !== null) {
      window.clearTimeout(copyHexTimerRef.current);
    }
    copyHexTimerRef.current = window.setTimeout(() => {
      setCopiedHex((prev) => (prev === hex ? null : prev));
    }, 1500);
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

  const renderLeadingIcon = () => {
    if (fontMeta) {
      return <Type className="w-3.5 h-3.5 text-ink-muted shrink-0 mt-1" aria-hidden="true" />;
    }
    if (paletteMeta) {
      return <Palette className="w-3.5 h-3.5 text-ink-muted shrink-0 mt-1" aria-hidden="true" />;
    }
    if (componentMeta) {
      return <Code2 className="w-3.5 h-3.5 text-ink-muted shrink-0 mt-1" aria-hidden="true" />;
    }
    if (item.itemType === 'prompt') {
      return <Sparkles className="w-3.5 h-3.5 text-ink-muted shrink-0 mt-1" aria-hidden="true" />;
    }
    if (item.itemType === 'note') {
      return <FileText className="w-3.5 h-3.5 text-ink-muted shrink-0 mt-1" aria-hidden="true" />;
    }
    if (item.itemType === 'repo') {
      return <Github className="w-3.5 h-3.5 text-ink-muted shrink-0 mt-1" aria-hidden="true" />;
    }
    return null;
  };

  const hasPreview =
    Boolean(fontMeta) ||
    Boolean(paletteMeta) ||
    Boolean(item.content && (item.itemType === 'prompt' || componentMeta || item.itemType === 'note'));

  const titleRightPad =
    safeRepoHref && safeHref ? 'pr-24' : safeRepoHref ? 'pr-18' : safeHref ? 'pr-9' : '';

  return (
    <article
      className={`motion-card glass-surface glass-surface-hover group relative h-full bg-card border rounded-[22px] p-3.5 flex flex-col justify-between gap-2.5 ${
        isCategoryHighlighted
          ? categoryAccent.cardSurface
          : 'border-hairline hover:border-hairline-strong'
      }`}
    >
      {/* Full-card detail overlay trigger */}
      <button
        type="button"
        onClick={(e) => onInspect?.(item, e.currentTarget)}
        aria-label={`Open full details for ${item.title}`}
        className="text-left cursor-pointer rounded-[12px] focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2 before:content-[''] before:absolute before:inset-0 before:z-0"
      >
        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className={`flex items-start gap-2 min-w-0 ${titleRightPad}`}>
            {renderLeadingIcon()}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h3 className="font-display text-[15px] font-semibold text-ink leading-snug group-hover:underline underline-offset-4 decoration-ink/35 truncate">
                  {item.title}
                </h3>
                {!item.isPublic && (
                  <Lock
                    className="w-3 h-3 text-ink-muted shrink-0"
                    aria-label="Private"
                  />
                )}
              </div>
              {hostname && !fontMeta && !paletteMeta && (
                <p className="text-[11px] text-ink-muted truncate mt-0.5">
                  {hostname}
                </p>
              )}
            </div>
          </div>
        </div>

        <p
          className={`mt-2 text-[13px] text-ink-secondary leading-relaxed ${
            hasPreview ? 'line-clamp-2' : 'line-clamp-5'
          }`}
        >
          {item.description}
        </p>
      </button>

      {/* Independent External Website (Favicon) & GitHub Repo Buttons */}
      {(safeHref || safeRepoHref) && (
        <div className="absolute top-3 right-3 z-10 flex items-center gap-1">
          {safeRepoHref && (
            <a
              href={safeRepoHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.stopPropagation();
                onTrackVisit?.(item);
              }}
              aria-label={`Open GitHub repository for ${item.title}`}
              title="Open GitHub repository"
              className="motion-press pad-btn-xs inline-flex items-center gap-1 text-[11px] text-ink-secondary hover:text-ink hover:bg-raised/85 border border-transparent hover:border-hairline rounded-[8px]"
            >
              <Github className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">GitHub</span>
            </a>
          )}

          {safeHref && (
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.stopPropagation();
                onTrackVisit?.(item);
              }}
              aria-label={`Visit ${item.title} website`}
              title={hostname ? `Visit ${hostname}` : safeHref}
              className="motion-press w-7 h-7 inline-flex items-center justify-center text-ink-muted hover:text-ink bg-raised/55 hover:bg-raised border border-hairline/70 hover:border-hairline-strong rounded-[8px]"
            >
              {faviconUrl && !faviconFailed ? (
                <img
                  src={faviconUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setFaviconFailed(true)}
                  className="w-4 h-4 object-contain rounded-[2px] dark:bg-slate-200/95 dark:p-[2px] dark:rounded-[4px]"
                />
              ) : (
                <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </a>
          )}
        </div>
      )}

      {/* Type-Specific Live Preview Block (8px radius = 22px card - 14px padding) */}
      {hasPreview && (
        <div className="relative z-10 pointer-events-none">
          {fontMeta && (
            <div className="rounded-[8px] bg-raised/45 border border-hairline px-2.5 py-2">
              <p
                style={{
                  fontFamily: `"${fontMeta.headingFont}", var(--font-display)`,
                }}
                className="text-[15.5px] font-semibold text-ink leading-snug truncate"
              >
                {fontMeta.sampleText || item.title}
              </p>
              <p
                style={{
                  fontFamily: `"${fontMeta.bodyFont}", var(--font-sans)`,
                }}
                className="mt-0.5 text-[11.5px] text-ink-secondary truncate"
              >
                {fontMeta.headingFont} + {fontMeta.bodyFont}
                {fontMeta.source && fontMeta.source !== 'google'
                  ? ` · ${FONT_SOURCE_LABELS[fontMeta.source]}`
                  : fontMeta.aesthetic
                    ? ` · ${fontMeta.aesthetic}`
                    : ''}
              </p>
            </div>
          )}

          {paletteMeta && (
            <div className="pointer-events-none rounded-[8px] bg-raised/35 border border-hairline px-2.5 py-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {paletteMeta.colors.slice(0, 6).map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={(e) => handleCopySwatch(e, hex)}
                    data-copy-pulse={copiedHex === hex ? 'true' : undefined}
                    title={copiedHex === hex ? `Copied ${hex}` : `Copy ${hex}`}
                    aria-label={`Copy swatch ${hex}`}
                    style={{ backgroundColor: hex }}
                    className="haptic-copy-pop pointer-events-auto w-5 h-5 rounded-full border border-ink/15 hover:scale-110 transition-transform cursor-pointer shrink-0"
                  />
                ))}
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px] font-mono text-ink-muted">
                <span className="truncate">
                  {paletteMeta.colors.slice(0, 4).join(' · ')}
                </span>
                {copiedHex && (
                  <span aria-live="polite" className="text-ink font-medium shrink-0">
                    Copied {copiedHex}
                  </span>
                )}
              </div>
            </div>
          )}

          {!fontMeta &&
            !paletteMeta &&
            item.content &&
            (item.itemType === 'prompt' || componentMeta ? (
              <div className="pointer-events-none rounded-[8px] bg-raised/45 border border-hairline px-2.5 py-1.5">
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span className="text-[11px] font-medium text-ink-muted">
                    {componentMeta ? `${componentMeta.framework} Snippet` : 'Prompt'}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopySnippet}
                    data-copy-pulse={copiedContent ? 'true' : undefined}
                    aria-label={`Copy ${componentMeta ? 'code' : 'prompt'} for ${item.title}`}
                    className="haptic-copy-pop pointer-events-auto pad-btn-xs -mr-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-ink-secondary hover:text-ink hover:bg-card/80 rounded-[6px] cursor-pointer"
                  >
                    {copiedContent ? (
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
                </div>
                <p className="font-mono text-[11.5px] text-ink leading-snug line-clamp-2 pointer-events-none">
                  {item.content}
                </p>
              </div>
            ) : (
              <div className="rounded-[8px] bg-raised/35 border border-hairline px-2.5 py-1.5">
                <p className="text-[12px] text-ink-secondary leading-snug line-clamp-2">
                  {item.content}
                </p>
              </div>
            ))}
        </div>
      )}

      {/* Bottom Footer: Category Dot + Colored Label, Pricing, Tags & Admin Actions */}
      <div className="mt-auto pt-2.5 border-t border-hairline/80 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 text-[11.5px]">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <span
              aria-hidden="true"
              style={{ backgroundColor: categoryAccent.color }}
              className="w-2 h-2 rounded-full shrink-0"
            />
            <span
              style={{ color: categoryAccent.color }}
              className="font-medium truncate"
            >
              {item.category}
            </span>
          </span>

          {item.pricing && item.pricing !== 'N/A' && (
            <>
              <span aria-hidden="true" className="text-ink-muted">
                ·
              </span>
              <span className="text-ink-muted shrink-0">{item.pricing}</span>
            </>
          )}

          {item.tags.length > 0 && (
            <div className="relative z-10 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-ink-muted">
              <span aria-hidden="true">·</span>
              {item.tags.slice(0, 3).map((tag) => {
                const isSelected = selectedTag === tag;
                return onTagClick ? (
                  <button
                    key={tag}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTagClick(tag);
                    }}
                    className={`hover:text-ink transition-colors cursor-pointer rounded-[4px] ${
                      isSelected
                        ? 'text-ink font-medium underline underline-offset-4'
                        : 'text-ink-muted'
                    }`}
                  >
                    #{tag}
                  </button>
                ) : (
                  <span key={tag}>#{tag}</span>
                );
              })}
            </div>
          )}
        </div>

        {isAdmin && (
          <div
            className="relative z-10 flex items-center gap-1.5 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            {confirmingDelete ? (
              <>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  disabled={deleting}
                  className="pad-btn-xs text-xs font-medium text-danger hover:underline rounded-[6px] cursor-pointer"
                >
                  {deleting ? '…' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="pad-btn-xs text-xs text-ink-muted hover:text-ink rounded-[6px] cursor-pointer"
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onEdit?.(item)}
                  aria-label={`Edit ${item.title}`}
                  className="pad-icon text-ink-muted hover:text-ink hover:bg-raised/75 cursor-pointer rounded-[8px]"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('warning');
                    setConfirmingDelete(true);
                  }}
                  aria-label={`Delete ${item.title}`}
                  className="pad-icon text-ink-muted hover:text-danger hover:bg-danger/10 cursor-pointer rounded-[8px]"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

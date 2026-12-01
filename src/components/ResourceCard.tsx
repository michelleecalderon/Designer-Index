import { useEffect, useState, type MouseEvent } from 'react';
import {
  ArrowUpRight,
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
import { loadGoogleFonts } from '../utils/fonts.ts';
import { getFaviconUrl, getHostname, getSafeHref } from '../utils/url.ts';

interface ResourceCardProps {
  item: ResourceItem;
  isAdmin?: boolean;
  isCategoryHighlighted?: boolean;
  selectedTag?: string | null;
  onTagClick?: (tag: string) => void;
  onInspect?: (item: ResourceItem, triggerEl?: HTMLElement | null) => void;
  onEdit?: (item: ResourceItem) => void;
  onDelete?: (id: number) => Promise<void>;
}

/**
 * Uniform two-column Grid card:
 * - Same-size cards via CSS Grid `auto-rows-fr` + balanced preview block
 * - Header: favicon/icon, title, independent external Visit link, GitHub repo button if repo exists
 * - Body: concise description + type-specific preview (Google Fonts specimen, copyable palette swatches,
 *   prompt/component snippet, or note excerpt)
 * - Footer: category colored dot + colored label, pricing, and unboxed clickable #tags
 * - Clicking anywhere on the card opens the full ResourceDetailModal overlay
 */
export function ResourceCard({
  item,
  isAdmin = false,
  isCategoryHighlighted = false,
  selectedTag = null,
  onTagClick,
  onInspect,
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

  const isWebsiteOrRepo =
    !fontMeta &&
    !paletteMeta &&
    !componentMeta &&
    (item.itemType === 'link' || item.itemType === 'repo');
  const faviconUrl = isWebsiteOrRepo ? getFaviconUrl(item.url) : null;

  useEffect(() => {
    setFaviconFailed(false);
  }, [item.url]);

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

  const handleCopySnippet = async (e: MouseEvent) => {
    e.stopPropagation();
    if (!item.content) return;
    await copyText(item.content);
    setCopiedContent(true);
    window.setTimeout(() => setCopiedContent(false), 1800);
  };

  const handleCopySwatch = async (e: MouseEvent, hex: string) => {
    e.stopPropagation();
    await copyText(hex);
    setCopiedHex(hex);
    window.setTimeout(() => {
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
    if (faviconUrl && !faviconFailed) {
      return (
        <img
          src={faviconUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFaviconFailed(true)}
          className="w-4 h-4 object-contain shrink-0 mt-0.5 rounded-[2px]"
        />
      );
    }
    if (fontMeta) {
      return <Type className="w-4 h-4 text-ink-muted shrink-0 mt-0.5" aria-hidden="true" />;
    }
    if (paletteMeta) {
      return <Palette className="w-4 h-4 text-ink-muted shrink-0 mt-0.5" aria-hidden="true" />;
    }
    if (componentMeta) {
      return <Code2 className="w-4 h-4 text-ink-muted shrink-0 mt-0.5" aria-hidden="true" />;
    }
    if (item.itemType === 'prompt') {
      return <Sparkles className="w-4 h-4 text-ink-muted shrink-0 mt-0.5" aria-hidden="true" />;
    }
    if (item.itemType === 'note') {
      return <FileText className="w-4 h-4 text-ink-muted shrink-0 mt-0.5" aria-hidden="true" />;
    }
    if (item.itemType === 'repo') {
      return <Github className="w-4 h-4 text-ink-muted shrink-0 mt-0.5" aria-hidden="true" />;
    }
    if (safeHref) {
      return <Globe className="w-4 h-4 text-ink-muted shrink-0 mt-0.5" aria-hidden="true" />;
    }
    return null;
  };

  const hasPreview =
    Boolean(fontMeta) ||
    Boolean(paletteMeta) ||
    Boolean(item.content && (item.itemType === 'prompt' || componentMeta || item.itemType === 'note'));

  return (
    <article
      className={`motion-card group relative h-full min-h-[212px] bg-card border rounded-[24px] p-4 flex flex-col justify-between gap-3.5 ${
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
        <div className="flex items-start justify-between gap-3 min-w-0">
          <div className="flex items-start gap-2.5 min-w-0 pr-16">
            {renderLeadingIcon()}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h3 className="font-display text-[16px] font-semibold text-ink leading-snug group-hover:underline underline-offset-4 decoration-ink/35 truncate">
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
                <p className="text-[11.5px] text-ink-muted truncate mt-0.5">
                  {hostname}
                </p>
              )}
            </div>
          </div>
        </div>

        <p className="mt-2.5 text-[13.5px] text-ink-secondary leading-relaxed line-clamp-2">
          {item.description}
        </p>
      </button>

      {/* Independent External Website & GitHub Repo Buttons (top-4 right-4 = 16px inset -> 24px - 16px = 8px) */}
      {(safeHref || safeRepoHref) && (
        <div className="absolute top-4 right-4 z-10 flex items-center gap-1">
          {safeRepoHref && (
            <a
              href={safeRepoHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              aria-label={`Open GitHub repository for ${item.title}`}
              title="Open GitHub repository"
              className="motion-press pad-btn-xs inline-flex items-center gap-1 text-xs text-ink-secondary hover:text-ink hover:bg-raised/85 border border-transparent hover:border-hairline rounded-[8px]"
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
              onClick={(e) => e.stopPropagation()}
              aria-label={`Visit ${item.title} website`}
              title={hostname ?? safeHref}
              className="motion-press pad-icon inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-raised/85 rounded-[8px]"
            >
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      )}

      {/* Type-Specific Live Preview Block (8px radius = 24px card - 16px card padding) */}
      {hasPreview && (
        <div className="relative z-10 pointer-events-none">
          {fontMeta && (
            <div className="rounded-[8px] bg-raised/45 border border-hairline px-3.5 py-2.5">
              <p
                style={{
                  fontFamily: `"${fontMeta.headingFont}", var(--font-display)`,
                }}
                className="text-[17px] font-semibold text-ink leading-snug truncate"
              >
                {fontMeta.sampleText || item.title}
              </p>
              <p
                style={{
                  fontFamily: `"${fontMeta.bodyFont}", var(--font-sans)`,
                }}
                className="mt-1 text-xs text-ink-secondary truncate"
              >
                {fontMeta.headingFont} + {fontMeta.bodyFont}
                {fontMeta.aesthetic ? ` · ${fontMeta.aesthetic}` : ''}
              </p>
            </div>
          )}

          {paletteMeta && (
            <div
              className="pointer-events-auto rounded-[8px] bg-raised/35 border border-hairline p-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-1.5">
                {paletteMeta.colors.slice(0, 6).map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={(e) => handleCopySwatch(e, hex)}
                    title={copiedHex === hex ? `Copied ${hex}` : `Copy ${hex}`}
                    aria-label={`Copy swatch ${hex}`}
                    style={{ backgroundColor: hex }}
                    className="flex-1 h-8 rounded-[4px] border border-ink/15 hover:scale-[1.03] transition-transform cursor-pointer"
                  />
                ))}
              </div>
              <div className="mt-1.5 px-1 flex items-center justify-between gap-2 text-[11px] font-mono text-ink-muted">
                <span className="truncate">
                  {paletteMeta.colors.slice(0, 5).join(' · ')}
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
              <div className="pointer-events-auto rounded-[8px] bg-raised/45 border border-hairline px-3 py-2.5">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[11px] font-medium text-ink-muted">
                    {componentMeta ? `${componentMeta.framework} Snippet` : 'Prompt'}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopySnippet}
                    aria-label={`Copy ${componentMeta ? 'code' : 'prompt'} for ${item.title}`}
                    className="pad-btn-xs -mr-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-ink-secondary hover:text-ink hover:bg-card/80 rounded-[6px] cursor-pointer"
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
                <p className="font-mono text-[12px] text-ink leading-snug line-clamp-2 pointer-events-none">
                  {item.content}
                </p>
              </div>
            ) : (
              <div className="rounded-[8px] bg-raised/35 border border-hairline px-3 py-2.5">
                <p className="text-[12.5px] text-ink-secondary leading-snug line-clamp-2">
                  {item.content}
                </p>
              </div>
            ))}
        </div>
      )}

      {/* Bottom Footer: Category Dot + Colored Label, Pricing, Tags & Admin Actions */}
      <div className="mt-auto pt-3 border-t border-hairline/80 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <span
              aria-hidden="true"
              style={{ backgroundColor: categoryAccent.hex }}
              className="w-2 h-2 rounded-full shrink-0"
            />
            <span
              style={{ color: categoryAccent.hex }}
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
            <div className="relative z-10 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-ink-muted">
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
                  onClick={() => setConfirmingDelete(true)}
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

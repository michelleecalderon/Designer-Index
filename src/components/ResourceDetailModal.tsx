import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Github,
  Lock,
  Pencil,
  X,
} from 'lucide-react';
import type { ResourceItem } from '../shared/constants.ts';
import { getCategoryAccent, getPricingTheme } from '../shared/theme.ts';
import { getGoogleFontsBrowseUrl, loadGoogleFonts } from '../utils/fonts.ts';
import { getHostname, getRepoDisplayLabel, getSafeHref } from '../utils/url.ts';

interface ResourceDetailModalProps {
  item: ResourceItem | null;
  isAdmin?: boolean;
  isCategoryHighlighted?: boolean;
  selectedTag?: string | null;
  onClose: () => void;
  onTagClick?: (tag: string) => void;
  onEdit?: (item: ResourceItem) => void;
}

/**
 * Editorial folio reader modal for Prompts, Notes, Font Pairings, Color Palettes,
 * and Reusable Components—placing copy triggers directly on specimen/code plates
 * and keeping header navigation restrained and typographic.
 */
export function ResourceDetailModal({
  item,
  isAdmin = false,
  isCategoryHighlighted = false,
  selectedTag = null,
  onClose,
  onTagClick,
  onEdit,
}: ResourceDetailModalProps) {
  const [copied, setCopied] = useState(false);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);

  const fontMeta = item?.meta?.kind === 'font_pairing' ? item.meta : null;
  const paletteMeta = item?.meta?.kind === 'palette' ? item.meta : null;
  const componentMeta = item?.meta?.kind === 'component' ? item.meta : null;

  useEffect(() => {
    setCopied(false);
    setCopiedHex(null);
  }, [item?.id]);

  useEffect(() => {
    if (fontMeta) {
      loadGoogleFonts([fontMeta.headingFont, fontMeta.bodyFont]);
    }
  }, [fontMeta]);

  useEffect(() => {
    if (!item) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const safeHref = getSafeHref(item.url);
  const safeRepoHref = getSafeHref(item.repoUrl);
  const hostname = getHostname(item.url);
  const repoLabel = getRepoDisplayLabel(item.repoUrl);
  const pricingTheme = getPricingTheme(item.pricing);
  const categoryAccent = isCategoryHighlighted
    ? getCategoryAccent(item.category)
    : null;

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

  const handleCopyContent = async () => {
    const textToCopy =
      paletteMeta?.colors.join(', ') || item.content || item.description;
    if (!textToCopy) return;
    await copyText(textToCopy);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyHex = async (hex: string) => {
    await copyText(hex);
    setCopiedHex(hex);
    window.setTimeout(() => {
      setCopiedHex((prev) => (prev === hex ? null : prev));
    }, 1600);
  };

  const getTypeLabel = () => {
    if (fontMeta) {
      return `Font pairing${fontMeta.aesthetic ? ` · ${fontMeta.aesthetic}` : ''}`;
    }
    if (paletteMeta) return 'Color palette';
    if (componentMeta) return `Component · ${componentMeta.framework}`;
    if (item.itemType === 'prompt') return 'Prompt';
    return 'Note';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 backdrop-blur-[1px] p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="resource-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[86vh] flex flex-col bg-card border border-ink/20 rounded-[6px] overflow-hidden shadow-[0_20px_50px_-18px_rgba(31,27,22,0.28)]">
        {/* Top Folio Header */}
        <div className="px-6 sm:px-7 pt-6 pb-5 border-b border-hairline flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.1em] text-ink-muted mb-2">
              <span>{getTypeLabel()}</span>
              {!item.isPublic && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-medium text-ink">
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    <span>Private</span>
                  </span>
                </>
              )}
            </div>
            <h2
              id="resource-detail-title"
              className="font-display text-2xl sm:text-[26px] font-semibold text-ink leading-tight tracking-[-0.015em]"
            >
              {item.title}
            </h2>
          </div>

          <div className="flex items-center gap-3 shrink-0 pt-0.5">
            {safeRepoHref && (
              <a
                href={safeRepoHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink hover:underline underline-offset-4 whitespace-nowrap"
              >
                <Github className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Repo</span>
              </a>
            )}

            {isAdmin && onEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(item);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Edit</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close detail view"
              className="motion-press inline-flex items-center justify-center w-8 h-8 text-ink-muted hover:text-ink rounded-[3px] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Specimen / Reading Body */}
        <div className="px-6 sm:px-7 py-6 overflow-y-auto space-y-6">
          <p className="text-[15px] text-ink-secondary leading-relaxed max-w-prose">
            {item.description}
          </p>

          {fontMeta && (
            <div className="py-5 border-y border-hairline space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span>
                  Heading: <strong className="font-semibold text-ink">{fontMeta.headingFont}</strong>
                  <span className="mx-2" aria-hidden="true">·</span>
                  Body: <strong className="font-semibold text-ink">{fontMeta.bodyFont}</strong>
                </span>
                {fontMeta.aesthetic && (
                  <span className="font-mono text-[11px]">{fontMeta.aesthetic}</span>
                )}
              </div>

              <div>
                <p
                  style={{
                    fontFamily: `"${fontMeta.headingFont}", var(--font-display)`,
                  }}
                  className="text-2xl sm:text-3xl font-semibold text-ink leading-tight"
                >
                  {fontMeta.sampleText ||
                    'Design systems built with clarity, rhythm, and quiet confidence.'}
                </p>
                <p
                  style={{
                    fontFamily: `"${fontMeta.bodyFont}", var(--font-sans)`,
                  }}
                  className="mt-3 text-[15px] text-ink-secondary leading-relaxed max-w-prose"
                >
                  Sphinx of black quartz, judge my vow — 0123456789. Body copy rendered in{' '}
                  {fontMeta.bodyFont} to preview contrast, aperture, and reading measure alongside{' '}
                  {fontMeta.headingFont}.
                </p>
              </div>

              <div>
                <a
                  href={getGoogleFontsBrowseUrl(
                    fontMeta.headingFont,
                    fontMeta.bodyFont
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink hover:underline underline-offset-4 decoration-ink-muted"
                >
                  <span>Inspect on Google Fonts</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          )}

          {paletteMeta && (
            <div className="py-5 border-y border-hairline space-y-4">
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
                  Swatches ({paletteMeta.colors.length})
                </span>
                <button
                  type="button"
                  onClick={handleCopyContent}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-ink hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
                  aria-live="polite"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copied all</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy all hexes</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {paletteMeta.colors.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => handleCopyHex(hex)}
                    className="motion-press text-left group/swatch cursor-pointer"
                  >
                    <div
                      style={{ backgroundColor: hex }}
                      className="w-full h-16 rounded-[3px] border border-ink/15"
                    />
                    <div className="mt-1.5 flex items-center justify-between gap-1 text-xs font-mono">
                      <span className="text-ink font-medium">{hex}</span>
                      <span className="text-ink-muted">
                        {copiedHex === hex ? 'Copied' : 'Copy'}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {item.content &&
            (item.itemType === 'prompt' || componentMeta ? (
              <div className="border-y border-hairline bg-raised/45">
                <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-hairline">
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
                    {componentMeta ? `${componentMeta.framework} Snippet` : 'Prompt Text'}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyContent}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-ink hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
                    aria-live="polite"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{componentMeta ? 'Copy code' : 'Copy prompt'}</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-4 font-mono text-[13px] leading-relaxed text-ink whitespace-pre-wrap break-words">
                  {item.content}
                </pre>
              </div>
            ) : (
              <div className="pt-4 border-t border-hairline text-[15px] text-ink leading-[1.75] whitespace-pre-wrap max-w-prose">
                {item.content}
              </div>
            ))}

          {(safeHref || safeRepoHref) && (
            <div className="flex flex-wrap items-center gap-5 pt-1">
              {safeHref && (
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-ink hover:underline underline-offset-4 decoration-ink-muted"
                >
                  <span>Open reference: {hostname ?? safeHref}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
              {safeRepoHref && (
                <a
                  href={safeRepoHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-ink hover:underline underline-offset-4 decoration-ink-muted"
                >
                  <Github className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{repoLabel ?? safeRepoHref}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </div>

        {/* Unboxed Accession Metadata Strip */}
        <div className="px-6 sm:px-7 py-3.5 border-t border-hairline flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span
              className={
                categoryAccent ? categoryAccent.cardCategoryText : 'text-ink-secondary'
              }
            >
              {item.category}
            </span>

            {item.pricing && item.pricing !== 'N/A' && (
              <>
                <span aria-hidden="true">·</span>
                <span className={pricingTheme ? pricingTheme.text : 'text-ink-muted'}>
                  {item.pricing}
                </span>
              </>
            )}

            {item.tags.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex flex-wrap items-center gap-x-2">
                  {item.tags.map((tag) => {
                    const active = selectedTag === tag;
                    return onTagClick ? (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          onTagClick(tag);
                          onClose();
                        }}
                        className={`hover:text-ink transition-colors cursor-pointer rounded-[2px] ${
                          active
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
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-[11px] font-mono text-ink-muted hover:text-ink cursor-pointer"
          >
            Close [Esc]
          </button>
        </div>
      </div>
    </div>
  );
}

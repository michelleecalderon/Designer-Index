import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Github,
  Lock,
  Pencil,
  X,
} from 'lucide-react';
import type { ResourceItem } from '../shared/constants.ts';
import { getCategoryAccent, getPricingTheme } from '../shared/theme.ts';
import { getFontSourceInfo, loadFontPairing } from '../utils/fonts.ts';
import { triggerHaptic } from '../utils/haptics.ts';
import {
  getFaviconUrl,
  getHostname,
  getRepoDisplayLabel,
  getSafeHref,
} from '../utils/url.ts';

interface ResourceDetailModalProps {
  item: ResourceItem | null;
  isAdmin?: boolean;
  isCategoryHighlighted?: boolean;
  selectedTag?: string | null;
  positionLabel?: string | null;
  hasPrev?: boolean;
  hasNext?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  onClose: () => void;
  onTagClick?: (tag: string) => void;
  onTrackVisit?: (item: ResourceItem) => void;
  onEdit?: (item: ResourceItem) => void;
}

/**
 * Full resource detail overlay supporting websites/tools, repositories, font pairings,
 * color palettes, prompts, components, and notes with type-specific primary actions,
 * prev/next stepping, Escape/backdrop dismissal, and accessible keyboard focus management.
 */
export function ResourceDetailModal({
  item,
  isAdmin = false,
  isCategoryHighlighted = false,
  selectedTag = null,
  positionLabel = null,
  hasPrev = false,
  hasNext = false,
  onPrev,
  onNext,
  onClose,
  onTagClick,
  onTrackVisit,
  onEdit,
}: ResourceDetailModalProps) {
  const [copied, setCopied] = useState(false);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [faviconFailed, setFaviconFailed] = useState(false);
  const [stepPulsing, setStepPulsing] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const prevItemIdRef = useRef<number | null>(null);
  const stepPulseTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const copyHexTimerRef = useRef<number | null>(null);

  const fontMeta = item?.meta?.kind === 'font_pairing' ? item.meta : null;
  const paletteMeta = item?.meta?.kind === 'palette' ? item.meta : null;
  const componentMeta = item?.meta?.kind === 'component' ? item.meta : null;

  useEffect(() => {
    setCopied(false);
    setCopiedHex(null);
    setFaviconFailed(false);
  }, [item?.id]);

  useEffect(() => {
    const nextId = item?.id ?? null;
    const prevId = prevItemIdRef.current;
    prevItemIdRef.current = nextId;

    if (nextId !== null && prevId !== null && nextId !== prevId) {
      setStepPulsing(true);
      if (stepPulseTimerRef.current !== null) {
        window.clearTimeout(stepPulseTimerRef.current);
      }
      stepPulseTimerRef.current = window.setTimeout(() => {
        setStepPulsing(false);
      }, 150);
    } else if (nextId === null) {
      setStepPulsing(false);
    }
  }, [item?.id]);

  useEffect(() => {
    if (item) {
      closeButtonRef.current?.focus();
    }
  }, [item?.id]);

  useEffect(() => {
    if (fontMeta) {
      loadFontPairing(fontMeta);
    }
  }, [fontMeta]);

  useEffect(() => {
    if (!item) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'ArrowLeft' && hasPrev && onPrev) {
        e.preventDefault();
        onPrev();
      } else if (e.key === 'ArrowRight' && hasNext && onNext) {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasNext, hasPrev, item, onClose, onNext, onPrev]);

  useEffect(() => {
    return () => {
      if (stepPulseTimerRef.current !== null) {
        window.clearTimeout(stepPulseTimerRef.current);
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (copyHexTimerRef.current !== null) {
        window.clearTimeout(copyHexTimerRef.current);
      }
    };
  }, []);

  if (!item) return null;

  const safeHref = getSafeHref(item.url);
  const safeRepoHref = getSafeHref(item.repoUrl);
  const hostname = getHostname(item.url);
  const repoLabel = getRepoDisplayLabel(item.repoUrl);
  const faviconUrl = getFaviconUrl(item.url);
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
    triggerHaptic('success');
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyHex = async (hex: string) => {
    await copyText(hex);
    triggerHaptic('success');
    setCopiedHex(hex);
    if (copyHexTimerRef.current !== null) {
      window.clearTimeout(copyHexTimerRef.current);
    }
    copyHexTimerRef.current = window.setTimeout(() => {
      setCopiedHex((prev) => (prev === hex ? null : prev));
    }, 1800);
  };

  const getTypeLabel = () => {
    if (fontMeta) {
      return `Font pairing${fontMeta.aesthetic ? ` · ${fontMeta.aesthetic}` : ''}`;
    }
    if (paletteMeta) return 'Color palette';
    if (componentMeta) return `Component · ${componentMeta.framework}`;
    if (item.itemType === 'prompt') return 'Prompt';
    if (item.itemType === 'repo') return 'Repository';
    if (item.itemType === 'link') return hostname ? `Website · ${hostname}` : 'Website';
    return 'Note';
  };

  const fontSourceInfo = fontMeta ? getFontSourceInfo(fontMeta) : null;

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-scrim backdrop-blur-[3px] p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="resource-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-step-pulse={stepPulsing ? 'true' : undefined}
        className="animate-modal-in haptic-modal-step glass-modal w-full max-w-2xl max-h-[86vh] flex flex-col bg-card-solid/95 border border-hairline rounded-[24px] overflow-hidden"
      >
        {/* Top Overlay Header */}
        <div className="px-6 sm:px-7 pt-6 pb-5 border-b border-hairline flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-ink-muted mb-1.5">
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
            <div className="flex items-center gap-3 min-w-0">
              {(item.itemType === 'link' || item.itemType === 'repo') &&
                !fontMeta &&
                !paletteMeta &&
                !componentMeta && (
                  <span className="w-6 h-6 rounded-[6px] flex items-center justify-center shrink-0 overflow-hidden">
                    {faviconUrl && !faviconFailed ? (
                      <img
                        src={faviconUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={() => setFaviconFailed(true)}
                        className="w-5 h-5 object-contain dark:bg-slate-200/95 dark:p-[2px] dark:rounded-[4px]"
                      />
                    ) : item.itemType === 'repo' ? (
                      <Github className="w-4 h-4 text-ink" aria-hidden="true" />
                    ) : null}
                  </span>
                )}
              <h2
                id="resource-detail-title"
                className="font-display text-2xl sm:text-[26px] font-semibold text-ink leading-tight tracking-[-0.015em]"
              >
                {item.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 pt-0.5">
            {(hasPrev || hasNext) && (
              <div
                className="inline-flex items-center gap-1 mr-0.5"
                role="group"
                aria-label="Browse resources"
              >
                <button
                  type="button"
                  onClick={onPrev}
                  disabled={!hasPrev}
                  aria-label="Previous resource"
                  title="Previous resource (Left arrow)"
                  className="motion-press pad-icon inline-flex items-center justify-center w-8 h-8 text-ink-secondary hover:text-ink hover:bg-raised/75 border border-hairline rounded-[9px] disabled:opacity-35 disabled:cursor-default cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
                {positionLabel && (
                  <span className="hidden sm:inline-block px-1 text-[11px] font-mono tabular-nums text-ink-muted select-none">
                    {positionLabel}
                  </span>
                )}
                <button
                  type="button"
                  onClick={onNext}
                  disabled={!hasNext}
                  aria-label="Next resource"
                  title="Next resource (Right arrow)"
                  className="motion-press pad-icon inline-flex items-center justify-center w-8 h-8 text-ink-secondary hover:text-ink hover:bg-raised/75 border border-hairline rounded-[9px] disabled:opacity-35 disabled:cursor-default cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {isAdmin && onEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(item);
                }}
                className="motion-press pad-btn-xs inline-flex items-center gap-1 min-h-[36px] text-xs font-medium text-ink-secondary hover:text-ink hover:bg-raised/75 rounded-[10px] whitespace-nowrap cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Edit</span>
              </button>
            )}

            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Close detail overlay"
              className="motion-press pad-icon inline-flex items-center justify-center w-9 h-9 text-ink-muted hover:text-ink hover:bg-raised/75 rounded-[10px] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Content & Type-Specific Body */}
        <div className="px-6 sm:px-7 py-6 overflow-y-auto space-y-6">
          <p className="text-[15px] text-ink-secondary leading-relaxed max-w-prose">
            {item.description}
          </p>

          {/* Font Pairing Specimen + Notes + Multi-Foundry Source Link */}
          {fontMeta && fontSourceInfo && (
            <div className="py-5 border-y border-hairline space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span>
                  Heading:{' '}
                  <strong className="font-semibold text-ink">
                    {fontMeta.headingFont}
                  </strong>
                  <span className="mx-2" aria-hidden="true">
                    ·
                  </span>
                  Body:{' '}
                  <strong className="font-semibold text-ink">
                    {fontMeta.bodyFont}
                  </strong>
                </span>
                <span className="text-xs text-ink-muted">
                  {fontSourceInfo.sourceLabel}
                  {fontMeta.aesthetic ? ` · ${fontMeta.aesthetic}` : ''}
                </span>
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

              {item.content && (
                <div className="pt-3 border-t border-hairline/70 text-sm text-ink-secondary leading-relaxed whitespace-pre-wrap max-w-prose">
                  {item.content}
                </div>
              )}

              <div>
                <a
                  href={safeHref ?? fontSourceInfo.browseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackVisit?.(item)}
                  className="motion-press pad-btn-sm inline-flex items-center gap-1.5 min-h-[38px] text-xs font-medium bg-raised/75 border border-hairline-strong hover:border-ink text-ink rounded-[10px]"
                >
                  <span>{fontSourceInfo.actionLabel}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          )}

          {/* Color Palette Swatches + Click-to-Copy Feedback */}
          {paletteMeta && (
            <div className="py-5 border-y border-hairline space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-medium text-ink-muted">
                    Swatches ({paletteMeta.colors.length})
                  </span>
                  {copiedHex && (
                    <span
                      role="status"
                      aria-live="polite"
                      className="font-mono text-xs text-ink font-medium"
                    >
                      · Copied {copiedHex}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleCopyContent}
                  data-copy-pulse={copied ? 'true' : undefined}
                  className="haptic-copy-pop motion-press pad-btn-xs inline-flex items-center gap-1.5 text-xs font-medium text-ink hover:bg-raised/75 rounded-[8px] whitespace-nowrap cursor-pointer"
                  aria-live="polite"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copied all hexes</span>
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
                {paletteMeta.colors.map((hex) => {
                  const isHexCopied = copiedHex === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => handleCopyHex(hex)}
                      data-copy-pulse={isHexCopied ? 'true' : undefined}
                      aria-label={`Copy swatch color ${hex}`}
                      className="haptic-copy-pop motion-press text-left group/swatch cursor-pointer p-1.5 -m-1.5 hover:bg-raised/45 rounded-[14px]"
                    >
                      <div
                        style={{ backgroundColor: hex }}
                        className="w-full h-16 rounded-[8px] border border-ink/15"
                      />
                      <div className="mt-1.5 px-0.5 flex items-center justify-between gap-1 text-xs font-mono">
                        <span className="text-ink font-medium">{hex}</span>
                        <span
                          className={
                            isHexCopied ? 'text-ink font-semibold' : 'text-ink-muted'
                          }
                        >
                          {isHexCopied ? 'Copied!' : 'Copy'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Prompt, Component Code, or Note Full Content */}
          {!fontMeta &&
            item.content &&
            (item.itemType === 'prompt' || componentMeta ? (
              <div className="border border-hairline rounded-[12px] bg-raised/45 overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-hairline">
                  <span className="text-xs font-medium text-ink-muted">
                    {componentMeta ? `${componentMeta.framework} Snippet` : 'Full Prompt'}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyContent}
                    data-copy-pulse={copied ? 'true' : undefined}
                    className="haptic-copy-pop motion-press pad-btn-xs inline-flex items-center gap-1.5 text-xs font-medium text-ink hover:bg-card/80 rounded-[8px] whitespace-nowrap cursor-pointer"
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
              <div className="pt-4 border-t border-hairline space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-ink-muted">
                    Notes
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyContent}
                    data-copy-pulse={copied ? 'true' : undefined}
                    className="haptic-copy-pop motion-press pad-btn-xs inline-flex items-center gap-1.5 text-xs font-medium text-ink hover:bg-raised/75 rounded-[8px] whitespace-nowrap cursor-pointer"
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
                        <span>Copy note</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="text-[15px] text-ink leading-[1.75] whitespace-pre-wrap max-w-prose">
                  {item.content}
                </div>
              </div>
            ))}

          {/* Primary Type-Specific External Actions */}
          {(safeHref || safeRepoHref) && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {safeHref && !fontMeta && (
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackVisit?.(item)}
                  className="motion-press pad-btn-md inline-flex items-center gap-2 min-h-[42px] text-xs font-medium bg-ink text-card-solid hover:bg-ink-secondary rounded-[10px]"
                >
                  <span>Visit website</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
              {safeRepoHref && (
                <a
                  href={safeRepoHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackVisit?.(item)}
                  className={`motion-press pad-btn-md inline-flex items-center gap-2 min-h-[42px] text-xs font-medium rounded-[10px] ${
                    !safeHref
                      ? 'bg-ink text-card-solid hover:bg-ink-secondary'
                      : 'border border-hairline-strong bg-canvas/70 hover:bg-raised hover:border-ink text-ink'
                  }`}
                >
                  <Github className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{repoLabel ? `Repository: ${repoLabel}` : 'Open repository'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </div>

        {/* Unboxed Metadata Footer */}
        <div className="px-6 sm:px-7 py-3.5 border-t border-hairline flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                style={{ backgroundColor: getCategoryAccent(item.category).color }}
                className="w-2 h-2 rounded-full shrink-0"
              />
              <span
                style={{ color: getCategoryAccent(item.category).color }}
                className={
                  categoryAccent
                    ? 'font-semibold underline decoration-2 underline-offset-4'
                    : 'font-medium'
                }
              >
                {item.category}
              </span>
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
            {item.createdAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  Added{' '}
                  {new Intl.DateTimeFormat(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  }).format(new Date(item.createdAt))}
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-xs text-ink-muted hover:text-ink cursor-pointer py-1"
          >
            Close (Esc)
          </button>
        </div>
      </div>
    </div>
  );
}

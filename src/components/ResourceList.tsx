import { useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Github,
  Lock,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { ResourceItem } from '../shared/constants.ts';
import { getCategoryAccent } from '../shared/theme.ts';
import { FONT_SOURCE_LABELS, loadFontPairing } from '../utils/fonts.ts';
import { triggerHaptic } from '../utils/haptics.ts';
import { getFaviconUrl, getHostname, getSafeHref } from '../utils/url.ts';

interface ResourceListProps {
  items: ResourceItem[];
  isAdmin?: boolean;
  selectedCategory: string;
  selectedTag?: string | null;
  onTagClick?: (tag: string) => void;
  onInspect?: (item: ResourceItem, triggerEl?: HTMLElement | null) => void;
  onTrackVisit?: (item: ResourceItem) => void;
  onEdit?: (item: ResourceItem) => void;
  onDelete?: (id: number) => Promise<void>;
}

function ListRowRowLeading({
  item,
  indexLabel,
}: {
  item: ResourceItem;
  indexLabel: string;
}) {
  const [faviconFailed, setFaviconFailed] = useState(false);

  const safeHref = getSafeHref(item.url);
  const safeRepoHref = getSafeHref(item.repoUrl);
  const primaryHref =
    item.itemType === 'repo' ? safeRepoHref ?? safeHref : safeHref ?? safeRepoHref;
  const faviconUrl = primaryHref ? getFaviconUrl(primaryHref) : null;
  const fontMeta = item.meta?.kind === 'font_pairing' ? item.meta : null;

  useEffect(() => {
    setFaviconFailed(false);
  }, [item.url, item.repoUrl]);

  if (fontMeta) {
    return (
      <span
        aria-hidden="true"
        style={{ fontFamily: `"${fontMeta.headingFont}", var(--font-display)` }}
        className="w-7 pt-0.5 text-center text-[15px] font-semibold leading-none text-ink shrink-0 select-none"
      >
        Aa
      </span>
    );
  }

  if (faviconUrl && !faviconFailed && item.meta?.kind !== 'component' && item.meta?.kind !== 'palette') {
    return (
      <span className="w-7 pt-0.5 flex items-center justify-center shrink-0">
        <img
          src={faviconUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFaviconFailed(true)}
          className="w-4 h-4 object-contain rounded-[3px]"
        />
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className="w-7 pt-1 text-center font-mono text-[11px] tabular-nums text-ink-muted shrink-0 select-none"
    >
      {indexLabel}
    </span>
  );
}

function ListRow({
  item,
  index,
  isAdmin,
  isHighlighted,
  selectedTag,
  onTagClick,
  onInspect,
  onTrackVisit,
  onEdit,
  onDelete,
}: {
  item: ResourceItem;
  index: number;
  isAdmin: boolean;
  isHighlighted: boolean;
  selectedTag: string | null;
  onTagClick?: (tag: string) => void;
  onInspect?: (item: ResourceItem, triggerEl?: HTMLElement | null) => void;
  onTrackVisit?: (item: ResourceItem) => void;
  onEdit?: (item: ResourceItem) => void;
  onDelete?: (id: number) => Promise<void>;
}) {
  const [copiedContent, setCopiedContent] = useState(false);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const copyContentTimerRef = useRef<number | null>(null);
  const copyHexTimerRef = useRef<number | null>(null);

  const safeHref = getSafeHref(item.url);
  const safeRepoHref = getSafeHref(item.repoUrl);
  const hostname = getHostname(safeHref ?? safeRepoHref);
  const categoryAccent = getCategoryAccent(item.category);

  const fontMeta = item.meta?.kind === 'font_pairing' ? item.meta : null;
  const paletteMeta = item.meta?.kind === 'palette' ? item.meta : null;
  const componentMeta = item.meta?.kind === 'component' ? item.meta : null;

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

  const getSubtitle = (): string | null => {
    if (componentMeta) {
      return `Component · ${componentMeta.framework}`;
    }
    if (paletteMeta) {
      return `Palette · ${paletteMeta.colors.length} ${paletteMeta.colors.length === 1 ? 'color' : 'colors'}`;
    }
    if (fontMeta) {
      const detail =
        fontMeta.source && fontMeta.source !== 'google'
          ? FONT_SOURCE_LABELS[fontMeta.source]
          : fontMeta.aesthetic;
      return detail ? `Type · ${detail}` : 'Type';
    }
    if (hostname) {
      return hostname;
    }
    if (item.itemType === 'prompt') return 'Prompt';
    if (item.itemType === 'note') return 'Note';
    return null;
  };

  const subtitle = getSubtitle();
  const indexLabel = String(index + 1).padStart(2, '0');
  const canCopyContent =
    Boolean(item.content) &&
    (item.itemType === 'prompt' ||
      item.itemType === 'note' ||
      Boolean(componentMeta));

  return (
    <li
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('a, button')) return;
        const trigger = e.currentTarget.querySelector<HTMLElement>(
          '[data-list-trigger="true"]'
        );
        onInspect?.(item, trigger ?? e.currentTarget);
      }}
      className="group px-4 sm:px-5 py-4 transition-colors duration-150 hover:bg-raised/35 cursor-pointer"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-5">
        {/* Left: Leading index/glyph + Editorial text block */}
        <div className="flex items-start gap-3 sm:gap-4 min-w-0 flex-1">
          <ListRowRowLeading item={item} indexLabel={indexLabel} />

          <div className="min-w-0 flex-1 space-y-1">
            {/* Row 1: Title + quiet mono inline qualifier */}
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
              <div className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
                <button
                  type="button"
                  data-list-trigger="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    onInspect?.(item, e.currentTarget);
                  }}
                  aria-label={`Open full details for ${item.title}`}
                  className="text-left font-display text-[15px] font-semibold text-ink group-hover:underline underline-offset-4 decoration-ink/35 truncate cursor-pointer rounded-[4px]"
                >
                  {item.title}
                </button>
                {!item.isPublic && (
                  <Lock
                    className="w-3 h-3 text-ink-muted shrink-0"
                    aria-label="Private"
                  />
                )}
              </div>

              {subtitle && (
                <span className="font-mono text-[11px] text-ink-muted truncate max-w-full">
                  {subtitle}
                </span>
              )}
            </div>

            {/* Row 2: Description */}
            <p className="text-[13px] text-ink-secondary leading-relaxed line-clamp-2 sm:line-clamp-1">
              {item.description}
            </p>

            {/* Row 3 (optional): Inline specimen for code, prompt, note, or live font pairing */}
            {fontMeta ? (
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 pt-0.5 text-xs">
                <span
                  style={{
                    fontFamily: `"${fontMeta.headingFont}", var(--font-display)`,
                  }}
                  className="text-[15px] font-semibold text-ink leading-snug"
                >
                  {fontMeta.sampleText || fontMeta.headingFont}
                </span>
                <span
                  style={{
                    fontFamily: `"${fontMeta.bodyFont}", var(--font-sans)`,
                  }}
                  className="text-[12px] text-ink-muted"
                >
                  {fontMeta.headingFont} + {fontMeta.bodyFont}
                </span>
              </div>
            ) : !paletteMeta && item.content ? (
              <p
                className={`pt-0.5 text-[11.5px] text-ink-muted truncate ${
                  componentMeta || item.itemType === 'prompt' ? 'font-mono' : ''
                }`}
              >
                {item.content}
              </p>
            ) : null}

            {/* Row 4: Category dot + colored name · Pricing · Clickable tags */}
            <div className="pt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: categoryAccent.hex }}
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                />
                <span
                  style={{ color: categoryAccent.hex }}
                  className={isHighlighted ? 'font-semibold' : 'font-medium'}
                >
                  {item.category}
                </span>
              </span>

              {item.pricing && item.pricing !== 'N/A' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.pricing}</span>
                </>
              )}

              {item.tags.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <div
                    className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {item.tags.slice(0, 4).map((tag) => {
                      const active = selectedTag === tag;
                      return onTagClick ? (
                        <button
                          key={tag}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTagClick(tag);
                          }}
                          className={`hover:text-ink transition-colors cursor-pointer rounded-[4px] ${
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
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right: Palette circles OR Copy / Repo / Visit buttons + Admin actions */}
        <div
          className="flex flex-wrap items-center justify-end gap-2 shrink-0 pl-10 sm:pl-0"
          onClick={(e) => e.stopPropagation()}
        >
          {paletteMeta && (
            <div className="flex items-center gap-1.5">
              {copiedHex && (
                <span
                  aria-live="polite"
                  className="text-[11px] font-mono text-ink-secondary mr-1"
                >
                  {copiedHex}
                </span>
              )}
              {paletteMeta.colors.slice(0, 6).map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={(e) => handleCopySwatch(e, hex)}
                  data-copy-pulse={copiedHex === hex ? 'true' : undefined}
                  title={copiedHex === hex ? `Copied ${hex}` : `Copy ${hex}`}
                  aria-label={`Copy swatch ${hex}`}
                  style={{ backgroundColor: hex }}
                  className="haptic-copy-pop w-5 h-5 rounded-full border border-ink/15 hover:scale-110 transition-transform cursor-pointer shrink-0"
                />
              ))}
            </div>
          )}

          {canCopyContent && (
            <button
              type="button"
              onClick={handleCopySnippet}
              data-copy-pulse={copiedContent ? 'true' : undefined}
              aria-label={`Copy content for ${item.title}`}
              className="haptic-copy-pop motion-press px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-ink bg-canvas/70 hover:bg-raised border border-hairline-strong rounded-[8px] whitespace-nowrap cursor-pointer"
            >
              {copiedContent ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>
          )}

          {safeRepoHref && (
            <a
              href={safeRepoHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onTrackVisit?.(item)}
              aria-label={`Open GitHub repository for ${item.title}`}
              className="motion-press px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink bg-canvas/70 hover:bg-raised border border-hairline-strong rounded-[8px] whitespace-nowrap"
            >
              <Github className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Repo</span>
            </a>
          )}

          {safeHref && (
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onTrackVisit?.(item)}
              aria-label={`Visit ${item.title} website`}
              className="motion-press px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-ink bg-canvas/70 hover:bg-raised border border-hairline-strong rounded-[8px] whitespace-nowrap"
            >
              <span>Visit</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          )}

          {isAdmin &&
            (confirmingDelete ? (
              <div className="flex items-center gap-1.5 ml-1">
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
              </div>
            ) : (
              <div className="flex items-center gap-1 ml-0.5">
                <button
                  type="button"
                  onClick={() => onEdit?.(item)}
                  aria-label={`Edit ${item.title}`}
                  className="pad-icon text-ink-muted hover:text-ink hover:bg-raised/75 rounded-[8px] cursor-pointer"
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
                  className="pad-icon text-ink-muted hover:text-danger hover:bg-danger/10 rounded-[8px] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
        </div>
      </div>
    </li>
  );
}

/**
 * Minimalist editorial archive list view:
 * - Single hairline-bordered surface divided by subtle horizontal rules
 * - Leading index numbers (01, 02...), live "Aa" font glyphs, or website favicons
 * - Concise inline metadata, font/code specimen line, and right-aligned actions or circular color swatches
 */
export function ResourceList({
  items,
  isAdmin = false,
  selectedCategory,
  selectedTag = null,
  onTagClick,
  onInspect,
  onTrackVisit,
  onEdit,
  onDelete,
}: ResourceListProps) {
  return (
    <div className="glass-surface bg-card border border-hairline rounded-[18px] overflow-hidden">
      <ul className="divide-y divide-hairline">
        {items.map((item, idx) => (
          <ListRow
            key={item.id}
            item={item}
            index={idx}
            isAdmin={isAdmin}
            isHighlighted={
              selectedCategory !== 'All' && selectedCategory === item.category
            }
            selectedTag={selectedTag}
            onTagClick={onTagClick}
            onInspect={onInspect}
            onTrackVisit={onTrackVisit}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ))}
      </ul>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Code2,
  FileText,
  Github,
  Globe,
  Info,
  Lock,
  Palette,
  Sparkles,
  Type,
} from 'lucide-react';
import { CATEGORIES, type ResourceItem } from '../shared/constants.ts';
import { getCategoryAccent } from '../shared/theme.ts';
import { getFaviconUrl, getHostname, getSafeHref } from '../utils/url.ts';

interface ResourceCategoryGridProps {
  items: ResourceItem[];
  onInspect: (item: ResourceItem, triggerEl?: HTMLElement | null) => void;
}

interface IndexItemRowProps {
  item: ResourceItem;
  onInspect: (item: ResourceItem, triggerEl?: HTMLElement | null) => void;
}

function IndexItemRow({ item, onInspect }: IndexItemRowProps) {
  const [faviconFailed, setFaviconFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const [openAbove, setOpenAbove] = useState(false);

  const rowRef = useRef<HTMLLIElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const safeHref = getSafeHref(item.url);
  const safeRepoHref = getSafeHref(item.repoUrl);
  const primaryHref =
    item.itemType === 'repo' ? safeRepoHref ?? safeHref : safeHref ?? safeRepoHref;
  const hostname = getHostname(primaryHref);
  const faviconUrl = primaryHref ? getFaviconUrl(primaryHref) : null;

  const fontMeta = item.meta?.kind === 'font_pairing' ? item.meta : null;
  const paletteMeta = item.meta?.kind === 'palette' ? item.meta : null;
  const componentMeta = item.meta?.kind === 'component' ? item.meta : null;

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearCloseTimer();
    };
  }, []);

  const updatePopoverPlacement = () => {
    const el = rowRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setAlignRight(rect.left + 296 > window.innerWidth - 16);
    setOpenAbove(rect.bottom + 170 > window.innerHeight - 16 && rect.top > 180);
  };

  const handleShow = () => {
    clearCloseTimer();
    updatePopoverPlacement();
    setOpen(true);
  };

  const handleScheduleHide = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 80);
  };

  const renderIcon = () => {
    if (faviconUrl && !faviconFailed) {
      return (
        <img
          src={faviconUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFaviconFailed(true)}
          className="w-4 h-4 object-contain shrink-0 rounded-[2px] dark:bg-slate-200/95 dark:p-[2px] dark:rounded-[4px]"
        />
      );
    }
    if (fontMeta) {
      return <Type className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />;
    }
    if (paletteMeta) {
      return <Palette className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />;
    }
    if (componentMeta) {
      return <Code2 className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />;
    }
    if (item.itemType === 'prompt') {
      return <Sparkles className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />;
    }
    if (item.itemType === 'note') {
      return <FileText className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />;
    }
    if (item.itemType === 'repo') {
      return <Github className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />;
    }
    return <Globe className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />;
  };

  return (
    <li
      ref={rowRef}
      onMouseEnter={handleShow}
      onMouseLeave={handleScheduleHide}
      onFocus={handleShow}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
      className={`relative min-w-0 ${open ? 'z-30' : 'z-0'}`}
    >
      <div className="flex items-center gap-2 min-w-0 py-0.5 group/item">
        {renderIcon()}

        {primaryHref ? (
          <a
            href={primaryHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[13.5px] font-medium text-ink hover:underline underline-offset-4 decoration-ink/40 truncate leading-snug rounded-[6px]"
          >
            {item.title}
          </a>
        ) : (
          <button
            type="button"
            onClick={(e) => onInspect(item, e.currentTarget)}
            className="text-left text-[13.5px] font-medium text-ink hover:underline underline-offset-4 decoration-ink/40 truncate leading-snug cursor-pointer rounded-[6px]"
          >
            {item.title}
          </button>
        )}

        {!item.isPublic && (
          <Lock
            className="w-3 h-3 text-ink-muted shrink-0"
            aria-label="Private"
          />
        )}

        {/* Subtle mobile/touch details button for linked rows */}
        {primaryHref && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onInspect(item, e.currentTarget);
            }}
            aria-label={`Open details for ${item.title}`}
            className="sm:hidden pad-icon ml-auto text-ink-muted hover:text-ink hover:bg-raised/75 rounded-[8px] shrink-0 cursor-pointer"
          >
            <Info className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Hover / Focus Popover (16px outer frame, 12px pad, 8px inner button) */}
      {open && (
        <div
          role="dialog"
          aria-label={`${item.title} summary`}
          onMouseEnter={handleShow}
          onMouseLeave={handleScheduleHide}
          className={`hidden sm:block absolute ${
            alignRight ? 'right-0' : 'left-0'
          } ${
            openAbove ? 'bottom-full pb-1.5' : 'top-full pt-1.5'
          } w-[284px] z-40`}
        >
          <div
            style={{ boxShadow: 'var(--shadow-dropdown)' }}
            className="animate-popover-in bg-card border border-hairline-strong rounded-[16px] p-3"
          >
            {hostname && (
              <p className="text-[11px] text-ink-muted truncate mb-1 px-0.5">
                {hostname}
              </p>
            )}
            <p className="text-[12.5px] text-ink-secondary leading-relaxed line-clamp-3 px-0.5">
              {item.description}
            </p>
            <div className="mt-2.5 pt-2 border-t border-hairline flex items-center justify-between gap-2 text-xs">
              <span className="text-[11px] text-ink-muted px-0.5">
                {item.pricing && item.pricing !== 'N/A' ? item.pricing : ''}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  onInspect(item, rowRef.current);
                }}
                className="motion-press pad-btn-xs inline-flex items-center gap-1 font-medium text-ink hover:bg-raised/80 rounded-[8px] cursor-pointer ml-auto"
              >
                <span>Open details</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * Categorized Index view inspired by minimalist hairline-ruled directories:
 * - Outer 18px tray with 6px inset wraps 12px category cells (12px + 6px = 18px)
 * - Displays each category's colored circle beside its category title
 * - Shows only favicon/type icon + clickable title inside each category box
 * - Hover/focus reveals a concentric 16px popover with description and "Open details"
 */
export function ResourceCategoryGrid({
  items,
  onInspect,
}: ResourceCategoryGridProps) {
  const groups = useMemo(() => {
    const byCategory = new Map<string, ResourceItem[]>();
    for (const category of CATEGORIES) {
      byCategory.set(category, []);
    }
    for (const item of items) {
      const list = byCategory.get(item.category);
      if (list) {
        list.push(item);
      } else {
        byCategory.set(item.category, [item]);
      }
    }

    return Array.from(byCategory.entries())
      .filter(([, groupItems]) => groupItems.length > 0)
      .map(([category, groupItems]) => ({
        category,
        items: groupItems,
      }));
  }, [items]);

  if (groups.length === 0) return null;

  if (groups.length === 1) {
    const onlyGroup = groups[0];
    const accent = getCategoryAccent(onlyGroup.category);
    return (
      <section
        aria-label={`${onlyGroup.category} index`}
        className="bg-card border border-hairline rounded-[20px] p-5 sm:p-6"
      >
        <div className="flex items-center gap-2 mb-4">
          <span
            aria-hidden="true"
            style={{ backgroundColor: accent.color }}
            className="w-2.5 h-2.5 rounded-full shrink-0"
          />
          <h2 className="font-display text-[15px] font-semibold text-ink tracking-tight">
            {onlyGroup.category}
          </h2>
        </div>

        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2">
          {onlyGroup.items.map((item) => (
            <IndexItemRow key={item.id} item={item} onInspect={onInspect} />
          ))}
        </ul>
      </section>
    );
  }

  const desktopCols =
    groups.length === 2 ? 2 : groups.length === 3 ? 3 : 4;

  const gridColsClass =
    desktopCols === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : desktopCols === 3
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  const wideGroupSet = new Set(
    desktopCols === 4
      ? groups
          .filter((g) => g.items.length >= 10)
          .map((g) => g.category)
      : []
  );

  const lgSpanTotal = groups.reduce(
    (sum, g) => sum + (wideGroupSet.has(g.category) ? 2 : 1),
    0
  );
  const lgTrailingEmpty = (desktopCols - (lgSpanTotal % desktopCols)) % desktopCols;

  const smSpanTotal = groups.reduce(
    (sum, g) => sum + (wideGroupSet.has(g.category) ? 2 : 1),
    0
  );
  const smTrailingEmpty = (2 - (smSpanTotal % 2)) % 2;

  return (
    <div
      className={`grid ${gridColsClass} gap-1.5 p-1.5 bg-raised/55 border border-hairline rounded-[18px]`}
    >
      {groups.map((group) => {
        const accent = getCategoryAccent(group.category);
        const isWide = wideGroupSet.has(group.category);
        return (
          <section
            key={group.category}
            aria-label={group.category}
            className={`bg-card border border-hairline/80 rounded-[12px] p-5 ${isWide ? 'sm:col-span-2' : ''}`}
          >
            <div className="flex items-center gap-2 mb-3.5">
              <span
                aria-hidden="true"
                style={{ backgroundColor: accent.color }}
                className="w-2.5 h-2.5 rounded-full shrink-0"
              />
              <h2 className="font-display text-[15px] font-semibold text-ink tracking-tight">
                {group.category}
              </h2>
            </div>

            <ul
              className={
                isWide
                  ? 'grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5'
                  : 'space-y-1.5'
              }
            >
              {group.items.map((item) => (
                <IndexItemRow key={item.id} item={item} onInspect={onInspect} />
              ))}
            </ul>
          </section>
        );
      })}

      {/* Neutral paper filler cells matching concentric 12px inner radius */}
      {smTrailingEmpty > 0 && (
        <div
          aria-hidden="true"
          className="hidden sm:block lg:hidden bg-card/65 border border-hairline/60 rounded-[12px]"
        />
      )}
      {lgTrailingEmpty > 0 && (
        <div
          aria-hidden="true"
          style={{ gridColumn: `span ${lgTrailingEmpty} / span ${lgTrailingEmpty}` }}
          className="hidden lg:block bg-card/65 border border-hairline/60 rounded-[12px]"
        />
      )}
    </div>
  );
}

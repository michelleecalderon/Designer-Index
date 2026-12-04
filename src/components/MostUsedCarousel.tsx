import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import type { ResourceItem } from '../shared/constants.ts';
import { getCategoryAccent } from '../shared/theme.ts';
import { getSafeHref } from '../utils/url.ts';

interface MostUsedCarouselProps {
  items: ResourceItem[];
  loading?: boolean;
  selectedCategory?: string;
  onInspect: (item: ResourceItem, triggerEl?: HTMLElement | null) => void;
  onTrackVisit?: (item: ResourceItem) => void;
}

/**
 * Horizontal snap carousel rendered directly above the search bar showing
 * compact frosted cards (linked title, description, category) of the most-used items.
 */
export function MostUsedCarousel({
  items,
  loading = false,
  selectedCategory = 'All',
  onInspect,
  onTrackVisit,
}: MostUsedCarouselProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const syncScrollBounds = useCallback(() => {
    const el = trackRef.current;
    if (!el) {
      setCanScrollPrev(false);
      setCanScrollNext(false);
      return;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollPrev(el.scrollLeft > 2);
    setCanScrollNext(maxScroll > 2 && el.scrollLeft < maxScroll - 2);
  }, []);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(syncScrollBounds);
    const el = trackRef.current;
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(syncScrollBounds);
      observer.observe(el);
    }
    window.addEventListener('resize', syncScrollBounds, { passive: true });
    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', syncScrollBounds);
    };
  }, [items, loading, syncScrollBounds]);

  const scrollByStep = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(240, Math.round(el.clientWidth * 0.8));
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({
      left: direction * step,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  };

  if (!loading && items.length === 0) {
    return null;
  }

  const edgeMask =
    canScrollPrev && canScrollNext
      ? 'linear-gradient(to right, transparent 0%, black 22px, black calc(100% - 22px), transparent 100%)'
      : canScrollPrev
        ? 'linear-gradient(to right, transparent 0%, black 22px, black 100%)'
        : canScrollNext
          ? 'linear-gradient(to right, black 0%, black calc(100% - 22px), transparent 100%)'
          : undefined;

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Most used resources"
      className="mb-4"
    >
      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Flame className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
          <h2 className="text-xs font-semibold tracking-tight text-ink">
            Most Used
          </h2>
        </div>

        {!loading && items.length > 1 && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollByStep(-1)}
              disabled={!canScrollPrev}
              aria-label="Previous most used resources"
              className="motion-press glass-control w-7 h-7 rounded-full inline-flex items-center justify-center bg-card border border-hairline hover:border-hairline-strong text-ink disabled:opacity-35 disabled:cursor-default cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollByStep(1)}
              disabled={!canScrollNext}
              aria-label="Next most used resources"
              className="motion-press glass-control w-7 h-7 rounded-full inline-flex items-center justify-center bg-card border border-hairline hover:border-hairline-strong text-ink disabled:opacity-35 disabled:cursor-default cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex gap-3 overflow-hidden py-1 -my-1">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="shrink-0 w-[78%] min-[480px]:w-[248px] sm:w-[258px] lg:w-[268px] h-[112px] glass-surface bg-card border border-hairline rounded-[18px] p-3.5 animate-pulse flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="h-3.5 w-32 bg-raised rounded-[5px]" />
                <div className="h-3 w-full bg-raised/70 rounded-[5px]" />
                <div className="h-3 w-2/3 bg-raised/60 rounded-[5px]" />
              </div>
              <div className="h-3 w-20 bg-raised/80 rounded-[5px]" />
            </div>
          ))}
        </div>
      ) : (
        <div
          ref={trackRef}
          onScroll={syncScrollBounds}
          style={
            edgeMask
              ? { maskImage: edgeMask, WebkitMaskImage: edgeMask }
              : undefined
          }
          className="flex items-stretch gap-3 overflow-x-auto scroll-smooth snap-x snap-mandatory scrollbar-none py-1.5 -my-1.5"
        >
          {items.map((item) => {
            const safeHref = getSafeHref(item.url);
            const safeRepoHref = getSafeHref(item.repoUrl);
            const primaryHref =
              item.itemType === 'repo'
                ? safeRepoHref ?? safeHref
                : safeHref ?? safeRepoHref;
            const categoryAccent = getCategoryAccent(item.category);
            const isHighlighted =
              selectedCategory !== 'All' && selectedCategory === item.category;

            return (
              <article
                key={item.id}
                className={`motion-card glass-surface glass-surface-hover group relative shrink-0 snap-start w-[78%] min-[480px]:w-[248px] sm:w-[258px] lg:w-[268px] bg-card border rounded-[18px] p-3.5 ${
                  isHighlighted
                    ? categoryAccent.cardSurface
                    : 'border-hairline hover:border-hairline-strong'
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => onInspect(item, e.currentTarget)}
                  aria-label={`Open full details for ${item.title}`}
                  className="absolute inset-0 z-0 rounded-[18px] cursor-pointer focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2"
                />

                <div className="relative z-10 pointer-events-none h-full flex flex-col justify-between gap-2.5">
                  <div className="min-w-0">
                    {primaryHref ? (
                      <a
                        href={primaryHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTrackVisit?.(item);
                        }}
                        aria-label={`Visit ${item.title} (opens in new tab)`}
                        className="pointer-events-auto inline-flex items-center gap-1 max-w-full font-display text-[14px] font-semibold text-ink leading-snug hover:underline underline-offset-4 decoration-ink/40 rounded-[4px]"
                      >
                        <span className="truncate">{item.title}</span>
                        <ArrowUpRight
                          className="w-3.5 h-3.5 text-ink-muted shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                          aria-hidden="true"
                        />
                      </a>
                    ) : (
                      <h3 className="font-display text-[14px] font-semibold text-ink leading-snug group-hover:underline underline-offset-4 decoration-ink/35 truncate">
                        {item.title}
                      </h3>
                    )}

                    <p className="mt-1 text-[12.5px] text-ink-secondary leading-relaxed line-clamp-2">
                      {item.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 text-[11.5px] min-w-0">
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: categoryAccent.color }}
                      className="w-2 h-2 rounded-full shrink-0"
                    />
                    <span
                      style={{ color: categoryAccent.color }}
                      className={
                        isHighlighted
                          ? 'font-semibold truncate'
                          : 'font-medium truncate'
                      }
                    >
                      {item.category}
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

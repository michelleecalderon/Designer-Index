import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import type { ResourceItem } from '../shared/constants.ts';
import { getCategoryAccent } from '../shared/theme.ts';
import { triggerHaptic } from '../utils/haptics.ts';
import { getSafeHref } from '../utils/url.ts';

export const MOST_USED_MAX_ITEMS = 8;

interface MostUsedCarouselProps {
  items: ResourceItem[];
  loading?: boolean;
  selectedCategory?: string;
  onInspect: (item: ResourceItem, triggerEl?: HTMLElement | null) => void;
  onTrackVisit?: (item: ResourceItem) => void;
}

interface CarouselSlotMatch {
  setIndex: number;
  cardIndex: number;
  slotKey: string;
}

/**
 * Horizontal snap carousel above the search bar showing up to 8 most-used resources.
 * When cards overflow the viewport, it forms a seamless 3-set infinite ring so
 * scrolling or stepping past the 8th item glides smoothly into the 1st item (and vice versa),
 * while firing crisp roulette haptic ticks and subtle micro-pulses at card snap boundaries.
 */
export function MostUsedCarousel({
  items,
  loading = false,
  selectedCategory = 'All',
  onInspect,
  onTrackVisit,
}: MostUsedCarouselProps) {
  const boundedItems = useMemo(
    () => items.slice(0, MOST_USED_MAX_ITEMS),
    [items]
  );

  const trackRef = useRef<HTMLDivElement | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const programScrollTimerRef = useRef<number | null>(null);
  const snapPulseTimerRef = useRef<number | null>(null);
  const isNormalizingRef = useRef(false);
  const isProgrammaticScrollRef = useRef(false);
  const prevShouldLoopRef = useRef(false);
  const lastCardIndexRef = useRef<number | null>(null);
  const lastScrollGestureAtRef = useRef<number>(0);

  const [shouldLoop, setShouldLoop] = useState(false);
  const [pulsingSlotKey, setPulsingSlotKey] = useState<string | null>(null);

  const findLeadingCardSlot = useCallback(
    (el: HTMLDivElement): CarouselSlotMatch | null => {
      const cards = el.querySelectorAll<HTMLElement>(
        '[data-carousel-set][data-card-index]'
      );
      if (cards.length === 0) return null;

      const currentLeft = el.scrollLeft;
      let bestCard: HTMLElement | null = null;
      let bestDistance = Number.POSITIVE_INFINITY;

      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        const distance = Math.abs(card.offsetLeft - currentLeft);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestCard = card;
        }
      }

      if (!bestCard) return null;
      const setIndex = Number(bestCard.dataset.carouselSet ?? '1');
      const cardIndex = Number(bestCard.dataset.cardIndex ?? '0');
      return {
        setIndex,
        cardIndex,
        slotKey: `${setIndex}-${cardIndex}`,
      };
    },
    []
  );

  const triggerSnapPulse = useCallback((slotKey: string) => {
    setPulsingSlotKey(slotKey);
    if (snapPulseTimerRef.current !== null) {
      window.clearTimeout(snapPulseTimerRef.current);
    }
    snapPulseTimerRef.current = window.setTimeout(() => {
      setPulsingSlotKey((prev) => (prev === slotKey ? null : prev));
    }, 160);
  }, []);

  const getSegmentWidth = useCallback((el: HTMLDivElement): number => {
    const firstSetCard = el.querySelector<HTMLElement>(
      '[data-carousel-set="1"][data-card-index="0"]'
    );
    const prevSetCard = el.querySelector<HTMLElement>(
      '[data-carousel-set="0"][data-card-index="0"]'
    );
    if (firstSetCard && prevSetCard) {
      const span = firstSetCard.offsetLeft - prevSetCard.offsetLeft;
      if (span > 0) return span;
    }

    const cards = Array.from(
      el.querySelectorAll<HTMLElement>('[data-carousel-set="1"]')
    );
    if (cards.length > 0) {
      const first = cards[0];
      const last = cards[cards.length - 1];
      const gap = cards.length > 1 ? cards[1].offsetLeft - (first.offsetLeft + first.offsetWidth) : 12;
      return last.offsetLeft + last.offsetWidth - first.offsetLeft + Math.max(0, gap);
    }

    return 0;
  }, []);

  const normalizeLoopOffset = useCallback(
    (el: HTMLDivElement) => {
      if (!shouldLoop || isNormalizingRef.current) return;
      const segmentWidth = getSegmentWidth(el);
      if (segmentWidth <= 0) return;

      const current = el.scrollLeft;
      let target: number | null = null;

      if (current < segmentWidth * 0.5) {
        target = current + segmentWidth;
      } else if (current >= segmentWidth * 1.5) {
        target = current - segmentWidth;
      }

      if (target !== null) {
        isNormalizingRef.current = true;
        el.scrollTo({ left: target, behavior: 'auto' });
        const slot = findLeadingCardSlot(el);
        if (slot) {
          lastCardIndexRef.current = slot.cardIndex;
        }
        window.requestAnimationFrame(() => {
          isNormalizingRef.current = false;
        });
      }
    },
    [findLeadingCardSlot, getSegmentWidth, shouldLoop]
  );

  // Measure whether the bounded items overflow the container width to enable infinite ring looping.
  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el || loading || boundedItems.length <= 1) {
      setShouldLoop(false);
      return;
    }

    const checkOverflow = () => {
      if (!trackRef.current) return;
      const containerWidth = trackRef.current.clientWidth;
      const cards = Array.from(
        trackRef.current.querySelectorAll<HTMLElement>('[data-carousel-set="1"]')
      );
      if (cards.length <= 1 || containerWidth <= 0) {
        setShouldLoop(false);
        return;
      }
      const first = cards[0];
      const last = cards[cards.length - 1];
      const contentWidth = last.offsetLeft + last.offsetWidth - first.offsetLeft;
      setShouldLoop(contentWidth > containerWidth + 4);
    };

    checkOverflow();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(checkOverflow);
      observer.observe(el);
    }
    window.addEventListener('resize', checkOverflow, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', checkOverflow);
    };
  }, [boundedItems, loading]);

  // Center track on the middle primary set (set 1) whenever looping activates.
  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    if (shouldLoop && !prevShouldLoopRef.current) {
      const segmentWidth = getSegmentWidth(el);
      if (segmentWidth > 0) {
        isNormalizingRef.current = true;
        el.scrollTo({ left: segmentWidth, behavior: 'auto' });
        const slot = findLeadingCardSlot(el);
        lastCardIndexRef.current = slot?.cardIndex ?? 0;
        window.requestAnimationFrame(() => {
          isNormalizingRef.current = false;
        });
      }
    } else if (lastCardIndexRef.current === null && boundedItems.length > 0) {
      const slot = findLeadingCardSlot(el);
      lastCardIndexRef.current = slot?.cardIndex ?? 0;
    }
    prevShouldLoopRef.current = shouldLoop;
  }, [shouldLoop, boundedItems, findLeadingCardSlot, getSegmentWidth]);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
      if (programScrollTimerRef.current !== null) {
        window.clearTimeout(programScrollTimerRef.current);
      }
      if (snapPulseTimerRef.current !== null) {
        window.clearTimeout(snapPulseTimerRef.current);
      }
    };
  }, []);

  const markScrollGesture = useCallback(() => {
    lastScrollGestureAtRef.current =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
  }, []);

  const handleScroll = useCallback(() => {
    const el = trackRef.current;
    if (!el || isNormalizingRef.current) return;

    const nowMs =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
    const isActiveUserScroll =
      isProgrammaticScrollRef.current ||
      nowMs - lastScrollGestureAtRef.current <= 1400;

    const slot = findLeadingCardSlot(el);
    if (slot) {
      if (lastCardIndexRef.current === null || !isActiveUserScroll) {
        lastCardIndexRef.current = slot.cardIndex;
      } else if (slot.cardIndex !== lastCardIndexRef.current) {
        lastCardIndexRef.current = slot.cardIndex;
        triggerHaptic('tick');
        triggerSnapPulse(slot.slotKey);
      }
    }

    if (!shouldLoop) return;

    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
    }

    // Re-center silently after scrolling / snap momentum settles.
    const delay = isProgrammaticScrollRef.current ? 160 : 120;
    settleTimerRef.current = window.setTimeout(() => {
      isProgrammaticScrollRef.current = false;
      if (trackRef.current) {
        normalizeLoopOffset(trackRef.current);
      }
    }, delay);
  }, [findLeadingCardSlot, normalizeLoopOffset, shouldLoop, triggerSnapPulse]);

  const scrollByStep = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el || !shouldLoop) return;

    const segmentWidth = getSegmentWidth(el);
    if (segmentWidth <= 0) return;

    triggerHaptic('tick');

    const step = Math.min(
      Math.max(240, Math.round(el.clientWidth * 0.78)),
      Math.max(260, Math.round(segmentWidth * 0.45))
    );

    // Ensure enough track runway before starting a smooth glide near clones' outer edges.
    if (direction < 0 && el.scrollLeft - step < 8) {
      isNormalizingRef.current = true;
      el.scrollTo({ left: el.scrollLeft + segmentWidth, behavior: 'auto' });
      const slot = findLeadingCardSlot(el);
      if (slot) lastCardIndexRef.current = slot.cardIndex;
      isNormalizingRef.current = false;
    } else if (
      direction > 0 &&
      el.scrollLeft + step + el.clientWidth > el.scrollWidth - 8
    ) {
      isNormalizingRef.current = true;
      el.scrollTo({ left: el.scrollLeft - segmentWidth, behavior: 'auto' });
      const slot = findLeadingCardSlot(el);
      if (slot) lastCardIndexRef.current = slot.cardIndex;
      isNormalizingRef.current = false;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    isProgrammaticScrollRef.current = true;
    if (programScrollTimerRef.current !== null) {
      window.clearTimeout(programScrollTimerRef.current);
    }
    programScrollTimerRef.current = window.setTimeout(() => {
      isProgrammaticScrollRef.current = false;
      if (trackRef.current) {
        normalizeLoopOffset(trackRef.current);
      }
    }, prefersReducedMotion ? 30 : 420);

    el.scrollBy({
      left: direction * step,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  };

  if (!loading && boundedItems.length === 0) {
    return null;
  }

  const setsToRender = shouldLoop ? [0, 1, 2] : [1];
  const edgeMask = shouldLoop
    ? 'linear-gradient(to right, transparent 0%, black 22px, black calc(100% - 22px), transparent 100%)'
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
          {!loading && boundedItems.length > 0 && (
            <span className="text-[11px] font-normal tabular-nums text-ink-muted">
              · {boundedItems.length}
            </span>
          )}
        </div>

        {!loading && shouldLoop && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollByStep(-1)}
              aria-label="Previous most used resources"
              className="motion-press glass-control w-7 h-7 rounded-full inline-flex items-center justify-center bg-card border border-hairline hover:border-hairline-strong text-ink cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollByStep(1)}
              aria-label="Next most used resources"
              className="motion-press glass-control w-7 h-7 rounded-full inline-flex items-center justify-center bg-card border border-hairline hover:border-hairline-strong text-ink cursor-pointer"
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
          onScroll={handleScroll}
          onWheel={markScrollGesture}
          onTouchMove={markScrollGesture}
          onKeyDown={markScrollGesture}
          style={
            edgeMask
              ? { maskImage: edgeMask, WebkitMaskImage: edgeMask }
              : undefined
          }
          className="relative flex items-stretch gap-3 overflow-x-auto snap-x snap-mandatory scrollbar-none py-1.5 -my-1.5"
        >
          {setsToRender.map((setIndex) => {
            const isClone = setIndex !== 1;
            return boundedItems.map((item, cardIndex) => {
              const slotKey = `${setIndex}-${cardIndex}`;
              const isSnapPulsing = pulsingSlotKey === slotKey;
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
                  key={`${setIndex}-${item.id}`}
                  data-carousel-set={setIndex}
                  data-card-index={cardIndex}
                  data-snap-pulse={isSnapPulsing ? 'true' : undefined}
                  aria-hidden={isClone ? 'true' : undefined}
                  className={`haptic-roulette-card motion-card glass-surface glass-surface-hover group relative shrink-0 snap-start w-[78%] min-[480px]:w-[248px] sm:w-[258px] lg:w-[268px] bg-card border rounded-[18px] p-3.5 ${
                    isHighlighted
                      ? categoryAccent.cardSurface
                      : 'border-hairline hover:border-hairline-strong'
                  }`}
                >
                  <button
                    type="button"
                    tabIndex={isClone ? -1 : undefined}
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
                          tabIndex={isClone ? -1 : undefined}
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
            });
          })}
        </div>
      )}
    </section>
  );
}

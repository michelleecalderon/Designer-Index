import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { CATEGORIES } from '../shared/constants.ts';
import { getCategoryAccent } from '../shared/theme.ts';

interface CategorySidebarProps {
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  categoryCounts: Record<string, number>;
  totalCount: number;
}

/**
 * Editorial category index rail without boxed pill backgrounds:
 * uses mono index numbers, right-aligned tabular counts, category-colored
 * underlines, and a RareUI-inspired sliding hairline accent bar.
 */
export function CategorySidebar({
  selectedCategory,
  onSelectCategory,
  categoryCounts,
  totalCount,
}: CategorySidebarProps) {
  const navRef = useRef<HTMLElement | null>(null);
  const buttonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [marker, setMarker] = useState<{ top: number; height: number } | null>(null);

  const activeHex = getCategoryAccent(selectedCategory).hex;

  const updateMarker = useCallback(() => {
    const el = buttonRefs.current.get(selectedCategory);
    if (!el) return;
    setMarker({
      top: el.offsetTop + 7,
      height: Math.max(14, el.offsetHeight - 14),
    });
  }, [selectedCategory]);

  useLayoutEffect(() => {
    updateMarker();
    const navEl = navRef.current;
    if (!navEl || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => updateMarker());
    observer.observe(navEl);
    return () => observer.disconnect();
  }, [updateMarker, totalCount]);

  const registerRef = (key: string) => (node: HTMLButtonElement | null) => {
    if (node) {
      buttonRefs.current.set(key, node);
    } else {
      buttonRefs.current.delete(key);
    }
  };

  return (
    <aside className="hidden lg:block w-60 shrink-0 lg:border-r lg:border-hairline lg:pr-7">
      <div className="sticky top-8">
        <div className="flex items-center justify-between gap-2 pb-2.5 mb-2 border-b border-hairline font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
          <span>Index</span>
          <span>Items</span>
        </div>

        <nav
          ref={navRef}
          aria-label="Resource categories"
          className="relative divide-y divide-hairline/60 pl-3"
        >
          {/* Sliding hairline active marker */}
          {marker && (
            <span
              aria-hidden="true"
              style={{
                transform: `translateY(${marker.top}px)`,
                height: `${marker.height}px`,
                backgroundColor: activeHex,
              }}
              className="absolute left-0 top-0 w-[2px] rounded-[2px] transition-[transform,height,background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] pointer-events-none"
            />
          )}

          <button
            ref={registerRef('All')}
            type="button"
            onClick={() => onSelectCategory('All')}
            aria-current={selectedCategory === 'All' ? 'true' : undefined}
            className={`motion-press w-full flex items-center justify-between gap-2 py-2.5 px-1 text-[13px] text-left cursor-pointer ${
              selectedCategory === 'All'
                ? 'text-ink font-semibold'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-[11px] tabular-nums text-ink-muted w-5 shrink-0">
                00
              </span>
              <span
                className={`truncate ${
                  selectedCategory === 'All'
                    ? 'underline decoration-2 underline-offset-4 decoration-ink'
                    : ''
                }`}
              >
                All Resources
              </span>
            </span>
            <span className="font-mono text-xs tabular-nums text-ink-muted shrink-0">
              {totalCount}
            </span>
          </button>

          {CATEGORIES.map((category, idx) => {
            const count = categoryCounts[category] ?? 0;
            const active = selectedCategory === category;
            const accent = getCategoryAccent(category);
            const indexLabel = String(idx + 1).padStart(2, '0');

            return (
              <button
                key={category}
                ref={registerRef(category)}
                type="button"
                onClick={() => onSelectCategory(category)}
                aria-current={active ? 'true' : undefined}
                className={`motion-press w-full flex items-center justify-between gap-2 py-2.5 px-1 text-[13px] text-left cursor-pointer ${
                  active
                    ? accent.sidebarActive
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted w-5 shrink-0">
                    {indexLabel}
                  </span>
                  <span
                    className={`truncate ${
                      active ? accent.sidebarLabelActive : ''
                    }`}
                  >
                    {category}
                  </span>
                </span>
                <span
                  className={`font-mono text-xs tabular-nums shrink-0 ${
                    active ? accent.sidebarCount : 'text-ink-muted'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </aside>
  );
}

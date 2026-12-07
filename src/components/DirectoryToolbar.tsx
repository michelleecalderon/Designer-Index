import {
  ArrowUpDown,
  ChevronDown,
  Columns3,
  LayoutGrid,
  List,
  Loader2,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from 'react';
import { CATEGORIES, type ResourceItemType } from '../shared/constants.ts';
import {
  SORT_OPTIONS,
  SORT_OPTION_META,
  type SortOption,
} from '../shared/sort.ts';
import { getCategoryAccent, getPricingTheme } from '../shared/theme.ts';
import { triggerHaptic } from '../utils/haptics.ts';
import { StyledSelect, type StyledSelectOption } from './StyledSelect.tsx';
import {
  LiquidGlassSegmented,
  type LiquidGlassOption,
} from './ui/liquid-glass-segmented.tsx';

export type PricingFilter = 'All' | 'Free' | 'Freemium' | 'Paid';
export type TypeFilter = 'all' | ResourceItemType;
export type ViewMode = 'grid' | 'list' | 'table' | 'index';

const PRICING_FILTERS: PricingFilter[] = ['All', 'Free', 'Freemium', 'Paid'];

const TYPE_TABS: Array<{ id: TypeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'link', label: 'Links' },
  { id: 'repo', label: 'Repos' },
  { id: 'prompt', label: 'Prompts' },
  { id: 'note', label: 'Notes' },
];

const VIEW_OPTIONS: Array<LiquidGlassOption<ViewMode>> = [
  {
    value: 'grid',
    label: 'Grid',
    title: 'Card Grid',
    ariaLabel: 'Grid view',
    Icon: LayoutGrid,
  },
  {
    value: 'list',
    label: 'List',
    title: 'Minimalist List',
    ariaLabel: 'List view',
    Icon: List,
  },
  {
    value: 'table',
    label: 'Table',
    title: 'Compact Table',
    ariaLabel: 'Table view',
    Icon: Table2,
  },
  {
    value: 'index',
    label: 'Index',
    title: 'Categorized Index',
    ariaLabel: 'Index view',
    Icon: Columns3,
  },
];

interface DirectoryToolbarProps {
  searchInputRef: RefObject<HTMLInputElement | null>;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onTriggerAISearch: () => void;
  aiSearching: boolean;
  aiActive: boolean;
  typeFilter: TypeFilter;
  onTypeChange: (value: TypeFilter) => void;
  typeCounts: Record<TypeFilter, number>;
  pricingFilter: PricingFilter;
  onPricingChange: (value: PricingFilter) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  selectedCategory: string;
  onCategoryChange: (category: string) => void;
  sortBy: SortOption;
  onSortChange: (sort: SortOption) => void;
  categoryCounts: Record<string, number>;
  totalCount: number;
}

/**
 * Compact translucent search bar with attached AI semantic search segment and streamlined
 * single-row filter bar: Category dropdown, Sort dropdown, consolidated Filters popover
 * (Type + Pricing), and Liquid Glass Grid / List / Table / Index view switcher.
 */
export function DirectoryToolbar({
  searchInputRef,
  searchQuery,
  onSearchChange,
  onTriggerAISearch,
  aiSearching,
  aiActive,
  typeFilter,
  onTypeChange,
  typeCounts,
  pricingFilter,
  onPricingChange,
  viewMode,
  onViewModeChange,
  selectedCategory,
  onCategoryChange,
  sortBy,
  onSortChange,
  categoryCounts,
  totalCount,
}: DirectoryToolbarProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersRootRef = useRef<HTMLDivElement | null>(null);
  const filtersTriggerRef = useRef<HTMLButtonElement | null>(null);
  const filtersPopoverId = useId();

  const hasQuery = searchQuery.trim().length > 0;
  const pricingDisabled = typeFilter === 'prompt' || typeFilter === 'note';
  const activeCategoryAccent =
    selectedCategory !== 'All' ? getCategoryAccent(selectedCategory) : null;

  const activeFiltersCount =
    (typeFilter !== 'all' ? 1 : 0) + (pricingFilter !== 'All' ? 1 : 0);

  useEffect(() => {
    if (!filtersOpen) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        filtersRootRef.current &&
        !filtersRootRef.current.contains(event.target as Node)
      ) {
        setFiltersOpen(false);
      }
    };

    const handleGlobalKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFiltersOpen(false);
        filtersTriggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('keydown', handleGlobalKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleGlobalKey);
    };
  }, [filtersOpen]);

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (hasQuery && !aiSearching) {
      triggerHaptic('detent');
      onTriggerAISearch();
    }
  };

  const categoryOptions = useMemo<StyledSelectOption[]>(
    () => [
      {
        value: 'All',
        label: 'All Categories',
        metaText: String(totalCount),
      },
      ...CATEGORIES.map((category) => ({
        value: category,
        label: category,
        metaText: String(categoryCounts[category] ?? 0),
        dotColor: getCategoryAccent(category).color,
      })),
    ],
    [categoryCounts, totalCount]
  );

  const sortOptions = useMemo<StyledSelectOption[]>(
    () =>
      SORT_OPTIONS.map((option) => ({
        value: option,
        label: SORT_OPTION_META[option].label,
        metaText: SORT_OPTION_META[option].hint,
      })),
    []
  );

  return (
    <div className="relative z-30 space-y-2.5">
      {/* Compact translucent frosted search bar (9px inner + 3px pad = 12px outer) */}
      <form
        onSubmit={handleFormSubmit}
        className="glass-control flex items-center h-9 p-[3px] gap-1 bg-search hover:bg-search-hover focus-within:bg-search-focus border border-search-border focus-within:border-ink/25 rounded-[12px] transition-colors"
      >
        <div className="relative flex-1 min-w-0 h-full flex items-center">
          <Search
            className="w-3.5 h-3.5 text-ink-muted ml-2.5 shrink-0 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search or ask AI…"
            aria-label="Search resources"
            className="w-full h-full pl-2 pr-2 bg-transparent focus:outline-none text-[13.5px] text-ink placeholder:text-ink-muted rounded-[9px]"
          />

          {hasQuery ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tick');
                onSearchChange('');
              }}
              aria-label="Clear search"
              className="motion-press pad-icon mr-1 inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-ink/[0.08] rounded-[7px] shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : (
            <span
              aria-hidden="true"
              className="hidden sm:inline-block mr-2 text-[11px] font-mono text-ink-muted/70 shrink-0 pointer-events-none select-none"
            >
              ⌘K
            </span>
          )}
        </div>

        <button
          type="submit"
          disabled={!hasQuery || aiSearching}
          aria-label={
            aiSearching
              ? 'Searching archive with AI'
              : !hasQuery
                ? 'Ask AI (type a query first)'
                : 'Ask AI to search by meaning'
          }
          className={`motion-press px-2.5 h-full inline-flex items-center gap-1.5 text-xs font-medium rounded-[9px] whitespace-nowrap shrink-0 ${
            aiActive
              ? 'bg-ink text-card cursor-pointer'
              : hasQuery && !aiSearching
                ? 'bg-ink/85 hover:bg-ink text-card cursor-pointer'
                : 'bg-ink/[0.06] text-ink-muted/80 cursor-not-allowed'
          }`}
        >
          {aiSearching ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              <span>Searching…</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ask AI</span>
            </>
          )}
        </button>
      </form>

      {/* Streamlined Filter & View Bar (2-row breathable on mobile, single-row on tablet/desktop) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-0.5 text-xs">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] sm:flex sm:items-center gap-2 min-w-0 w-full sm:w-auto">
          <div className="col-span-2 sm:col-span-1 min-w-0 sm:w-[192px]">
            <StyledSelect
              id="directory-category-select"
              ariaLabel="Filter by category"
              value={selectedCategory}
              onChange={onCategoryChange}
              options={categoryOptions}
              triggerClassName={`glass-control h-11 sm:h-9 px-3 border rounded-[10px] text-xs transition-colors ${
                activeCategoryAccent
                  ? activeCategoryAccent.mobileSelect
                  : 'bg-card border-hairline text-ink hover:border-hairline-strong'
              }`}
              menuClassName="w-full sm:w-auto sm:min-w-[244px]"
            />
          </div>

          <div className="min-w-0 sm:w-[168px]">
            <StyledSelect
              id="directory-sort-select"
              ariaLabel="Sort resources"
              value={sortBy}
              onChange={(nextValue) => onSortChange(nextValue as SortOption)}
              options={sortOptions}
              showTriggerMeta={false}
              leadingIcon={
                <ArrowUpDown
                  className="w-3.5 h-3.5 text-ink-muted shrink-0"
                  aria-hidden="true"
                />
              }
              triggerClassName={`glass-control h-11 sm:h-9 px-3 border rounded-[10px] text-xs transition-colors ${
                sortBy !== 'newest'
                  ? 'bg-card border-ink/25 text-ink font-medium'
                  : 'bg-card border-hairline text-ink hover:border-hairline-strong'
              }`}
              menuClassName="min-w-[232px] sm:min-w-[224px]"
            />
          </div>

          {/* Consolidated Filters Popover (Type + Pricing) */}
          <div
            ref={filtersRootRef}
            className={`relative shrink-0 ${filtersOpen ? 'z-40' : ''}`}
          >
            <button
              id="directory-filters-button"
              ref={filtersTriggerRef}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={filtersOpen}
              aria-controls={filtersPopoverId}
              onClick={() => {
                setFiltersOpen((prev) => {
                  triggerHaptic(prev ? 'tick' : 'detent');
                  return !prev;
                });
              }}
              className={`motion-press glass-control h-11 sm:h-9 px-3 inline-flex items-center gap-1.5 border rounded-[10px] text-xs whitespace-nowrap cursor-pointer transition-colors ${
                activeFiltersCount > 0 || filtersOpen
                  ? 'bg-card border-ink/25 text-ink font-medium'
                  : 'bg-card border-hairline text-ink hover:border-hairline-strong'
              }`}
            >
              <SlidersHorizontal
                className="w-3.5 h-3.5 text-ink-muted shrink-0"
                aria-hidden="true"
              />
              <span>Filters</span>
              {activeFiltersCount > 0 && (
                <span
                  aria-label={`${activeFiltersCount} active`}
                  className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10.5px] font-semibold tabular-nums bg-ink text-card-solid rounded-[6px]"
                >
                  {activeFiltersCount}
                </span>
              )}
              <ChevronDown
                aria-hidden="true"
                className={`w-3.5 h-3.5 text-ink-muted shrink-0 transition-transform duration-150 ${
                  filtersOpen ? 'rotate-180 text-ink' : ''
                }`}
              />
            </button>

            {filtersOpen && (
              <div
                id={filtersPopoverId}
                role="dialog"
                aria-label="Filter by type and pricing"
                className="animate-dropdown-in glass-popover absolute right-0 sm:left-0 sm:right-auto mt-1.5 z-50 w-[min(308px,calc(100vw-2rem))] bg-card-solid/95 border border-hairline rounded-[16px] p-3.5 space-y-3.5"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-hairline">
                  <span className="text-xs font-semibold text-ink">
                    Filter Resources
                  </span>
                  {activeFiltersCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tick');
                        onTypeChange('all');
                        onPricingChange('All');
                      }}
                      className="text-[11px] font-medium text-ink-secondary hover:text-ink hover:underline underline-offset-4 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* Type Filter Group */}
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-medium text-ink-muted">
                    Type
                  </span>
                  <div
                    className="grid grid-cols-2 gap-1.5"
                    role="group"
                    aria-label="Filter by resource type"
                  >
                    {TYPE_TABS.map((tab) => {
                      const active = typeFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic('tick');
                            onTypeChange(tab.id);
                          }}
                          aria-pressed={active}
                          className={`motion-press px-2.5 py-1.5 inline-flex items-center justify-between gap-2 text-xs rounded-[8px] cursor-pointer transition-colors ${
                            active
                              ? 'bg-raised/90 text-ink font-semibold border border-hairline-strong'
                              : 'text-ink-secondary hover:text-ink hover:bg-raised/55 border border-transparent'
                          }`}
                        >
                          <span className="truncate">{tab.label}</span>
                          <span className="text-[11px] font-normal tabular-nums text-ink-muted shrink-0">
                            {typeCounts[tab.id]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Pricing Filter Group */}
                <div className="space-y-1.5 pt-2.5 border-t border-hairline">
                  <div className="flex items-center justify-between gap-2">
                    <span className="block text-[11px] font-medium text-ink-muted">
                      Pricing
                    </span>
                    {pricingDisabled && (
                      <span className="text-[10.5px] text-ink-muted">
                        Not used for {typeFilter}s
                      </span>
                    )}
                  </div>
                  <div
                    className={`grid grid-cols-2 gap-1.5 transition-opacity ${
                      pricingDisabled ? 'opacity-45 pointer-events-none' : ''
                    }`}
                    role="group"
                    aria-label="Filter by pricing"
                    aria-disabled={pricingDisabled}
                  >
                    {PRICING_FILTERS.map((option) => {
                      const active = pricingFilter === option;
                      const pricingTheme = getPricingTheme(option);

                      return (
                        <button
                          key={option}
                          type="button"
                          disabled={pricingDisabled}
                          onClick={() => {
                            triggerHaptic('tick');
                            onPricingChange(option);
                          }}
                          aria-pressed={active}
                          className={`motion-press px-2.5 py-1.5 text-left text-xs rounded-[8px] cursor-pointer transition-colors ${
                            active
                              ? 'bg-raised/90 text-ink font-semibold border border-hairline-strong'
                              : `text-ink-secondary hover:bg-raised/55 border border-transparent ${
                                  pricingTheme?.filterHover ?? 'hover:text-ink'
                                }`
                          }`}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end shrink-0">
          <LiquidGlassSegmented
            layoutId="layout-view-pill"
            ariaLabel="Layout view"
            value={viewMode}
            options={VIEW_OPTIONS}
            onChange={onViewModeChange}
          />
        </div>
      </div>
    </div>
  );
}

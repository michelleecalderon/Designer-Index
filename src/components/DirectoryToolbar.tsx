import {
  ArrowUpDown,
  Columns3,
  LayoutGrid,
  List,
  Loader2,
  Search,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import { useMemo, type FormEvent, type RefObject } from 'react';
import { CATEGORIES, type ResourceItemType } from '../shared/constants.ts';
import {
  SORT_OPTIONS,
  SORT_OPTION_META,
  type SortOption,
} from '../shared/sort.ts';
import { getCategoryAccent, getPricingTheme } from '../shared/theme.ts';
import { StyledSelect, type StyledSelectOption } from './StyledSelect.tsx';
import {
  LiquidGlassSegmented,
  type LiquidGlassOption,
} from './ui/liquid-glass-segmented.tsx';

export type PricingFilter = 'All' | 'Free' | 'Freemium' | 'Paid';
export type TypeFilter = 'all' | ResourceItemType;
export type ViewMode = 'grid' | 'list' | 'table' | 'index';

const PRICING_FILTERS: PricingFilter[] = ['All', 'Free', 'Freemium', 'Paid'];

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
 * Compact translucent search bar with attached AI semantic search segment and unified
 * desktop + mobile filters: StyledSelect Category menu, Type tabs, Pricing toggles,
 * and Grid / List / Table / Index view switcher.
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
  const hasQuery = searchQuery.trim().length > 0;

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (hasQuery && !aiSearching) {
      onTriggerAISearch();
    }
  };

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

  const pricingDisabled = typeFilter === 'prompt' || typeFilter === 'note';
  const activeCategoryAccent =
    selectedCategory !== 'All' ? getCategoryAccent(selectedCategory) : null;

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
    <div className="relative z-30 space-y-3">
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
              onClick={() => onSearchChange('')}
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

      {/* Unified Filter & View Row (Category + Sort + Type + Pricing + Liquid Glass View Switcher) */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 pt-0.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 w-full sm:w-auto">
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
            <div className="min-w-0 sm:w-[192px]">
              <StyledSelect
                id="directory-category-select"
                ariaLabel="Filter by category"
                value={selectedCategory}
                onChange={onCategoryChange}
                options={categoryOptions}
                triggerClassName={`glass-control h-9 px-3 border rounded-[10px] text-xs transition-colors ${
                  activeCategoryAccent
                    ? activeCategoryAccent.mobileSelect
                    : 'bg-card border-hairline text-ink hover:border-hairline-strong'
                }`}
                menuClassName="sm:min-w-[232px]"
              />
            </div>

            <div className="min-w-0 sm:w-[172px]">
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
                triggerClassName={`glass-control h-9 px-3 border rounded-[10px] text-xs transition-colors ${
                  sortBy !== 'newest'
                    ? 'bg-card border-ink/25 text-ink font-medium'
                    : 'bg-card border-hairline text-ink hover:border-hairline-strong'
                }`}
                menuClassName="sm:min-w-[216px]"
              />
            </div>
          </div>

          <span
            className="hidden sm:inline-block h-3.5 w-px bg-hairline-strong"
            aria-hidden="true"
          />

          <div
            className="flex flex-wrap items-center gap-x-1 gap-y-1"
            role="group"
            aria-label="Filter by resource type"
          >
            {TYPE_TABS.map((tab) => {
              const active = typeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTypeChange(tab.id)}
                  aria-pressed={active}
                  className={`motion-press pad-btn-xs inline-flex items-baseline gap-1 rounded-[8px] whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-raised/85 text-ink font-semibold'
                      : 'text-ink-muted hover:text-ink hover:bg-raised/55'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="text-[11px] font-normal tabular-nums text-ink-muted">
                    {typeCounts[tab.id]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-x-3 gap-y-2 w-full sm:w-auto shrink-0">
          <div
            className={`flex items-center gap-x-1 transition-opacity ${
              pricingDisabled ? 'opacity-40 pointer-events-none' : ''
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
                  onClick={() => onPricingChange(option)}
                  aria-pressed={active}
                  className={`motion-press pad-btn-xs rounded-[8px] whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-raised/85 text-ink font-semibold'
                      : `text-ink-muted hover:bg-raised/55 ${pricingTheme?.filterHover ?? 'hover:text-ink'}`
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>

          <span className="hidden sm:inline-block h-3.5 w-px bg-hairline-strong" aria-hidden="true" />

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

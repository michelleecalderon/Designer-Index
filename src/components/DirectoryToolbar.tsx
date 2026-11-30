import { LayoutGrid, List, Loader2, Search, Sparkles, X } from 'lucide-react';
import type { FormEvent, RefObject } from 'react';
import { CATEGORIES, type ResourceItemType } from '../shared/constants.ts';
import { getCategoryAccent, getPricingTheme } from '../shared/theme.ts';

export type PricingFilter = 'All' | 'Free' | 'Freemium' | 'Paid';
export type TypeFilter = 'all' | ResourceItemType;
export type ViewMode = 'grid' | 'table';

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
  categoryCounts: Record<string, number>;
  totalCount: number;
}

/**
 * Editorial ledger search bar with flush attached AI semantic search segment
 * (disabled, loading, and active states) and flat typographic filter row.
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

  const pricingDisabled = typeFilter === 'prompt' || typeFilter === 'note';
  const mobileCategoryAccent =
    selectedCategory !== 'All' ? getCategoryAccent(selectedCategory) : null;

  return (
    <div className="space-y-3.5">
      {/* Primary architectural search band with flush right AI trigger */}
      <form
        onSubmit={handleFormSubmit}
        className="flex items-stretch h-11 bg-card border border-hairline-strong focus-within:border-ink rounded-[4px] overflow-hidden transition-colors"
      >
        <div className="relative flex-1 min-w-0 flex items-center">
          <Search
            className="w-4 h-4 text-ink-muted ml-3.5 shrink-0 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter index or ask AI…"
            aria-label="Search resources"
            className="w-full h-full pl-2.5 pr-3 bg-transparent focus:outline-none text-sm text-ink placeholder:text-ink-muted"
          />

          {hasQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="motion-press mr-2 inline-flex items-center justify-center w-6 h-6 text-ink-muted hover:text-ink rounded-[2px] shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : (
            <span
              aria-hidden="true"
              className="hidden sm:inline-block mr-3 text-[11px] font-mono text-ink-muted/70 shrink-0 pointer-events-none select-none"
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
          className={`motion-press inline-flex items-center gap-1.5 px-3.5 sm:px-4 text-xs font-medium border-l border-hairline whitespace-nowrap shrink-0 ${
            aiActive
              ? 'bg-ink text-card cursor-pointer'
              : hasQuery && !aiSearching
                ? 'bg-raised/70 hover:bg-ink text-ink hover:text-card cursor-pointer'
                : 'bg-canvas/70 text-ink-muted opacity-60 cursor-not-allowed'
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

      {/* Mobile category selector (< lg) */}
      <div className="lg:hidden">
        <label htmlFor="mobile-category-select" className="sr-only">
          Filter by category
        </label>
        <select
          id="mobile-category-select"
          value={selectedCategory}
          onChange={(e) => onCategoryChange(e.target.value)}
          className={`w-full h-11 px-3.5 border focus:border-ink focus:outline-none rounded-[4px] text-sm transition-colors ${
            mobileCategoryAccent
              ? mobileCategoryAccent.mobileSelect
              : 'bg-card border-hairline-strong text-ink'
          }`}
        >
          <option value="All">All Categories ({totalCount})</option>
          {CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {category} ({categoryCounts[category] ?? 0})
            </option>
          ))}
        </select>
      </div>

      {/* Quieter separate typographic row (label-only active underlines) */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 pt-0.5 text-xs">
        <div
          className="flex flex-wrap items-center gap-x-4 gap-y-1.5"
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
                className={`motion-press inline-flex items-baseline gap-1 py-1 whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-ink font-semibold'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <span
                  className={
                    active
                      ? 'underline decoration-2 underline-offset-[6px] decoration-ink'
                      : ''
                  }
                >
                  {tab.label}
                </span>
                <span className="font-mono text-[11px] font-normal tabular-nums text-ink-muted">
                  {typeCounts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 shrink-0">
          <div
            className={`flex items-center gap-x-3 transition-opacity ${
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
                  className={`motion-press py-1 whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-ink font-semibold underline decoration-2 underline-offset-[6px] decoration-ink'
                      : `text-ink-muted ${pricingTheme?.filterHover ?? 'hover:text-ink'}`
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>

          <span className="h-3.5 w-px bg-hairline-strong" aria-hidden="true" />

          <div
            className="flex items-center gap-x-3 shrink-0"
            role="group"
            aria-label="Layout view"
          >
            <button
              type="button"
              onClick={() => onViewModeChange('grid')}
              aria-pressed={viewMode === 'grid'}
              aria-label="Grid view"
              title="Card Grid"
              className={`motion-press inline-flex items-center gap-1 py-1 whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'grid'
                  ? 'text-ink font-semibold underline decoration-2 underline-offset-[6px] decoration-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Grid</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('table')}
              aria-pressed={viewMode === 'table'}
              aria-label="Table view"
              title="Compact Table"
              className={`motion-press inline-flex items-center gap-1 py-1 whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'table'
                  ? 'text-ink font-semibold underline decoration-2 underline-offset-[6px] decoration-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <List className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Table</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

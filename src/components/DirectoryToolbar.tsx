import {
  ChevronDown,
  Columns3,
  LayoutGrid,
  List,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { FormEvent, RefObject } from 'react';
import { CATEGORIES, type ResourceItemType } from '../shared/constants.ts';
import { getCategoryAccent, getPricingTheme } from '../shared/theme.ts';

export type PricingFilter = 'All' | 'Free' | 'Freemium' | 'Paid';
export type TypeFilter = 'all' | ResourceItemType;
export type ViewMode = 'grid' | 'table' | 'index';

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
 * Prominent search bar with attached AI semantic search segment and unified
 * desktop + mobile filters: Category dropdown, Type tabs, Pricing toggles,
 * and Grid / Table / Index view switcher.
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

  const VIEW_OPTIONS: Array<{
    id: ViewMode;
    label: string;
    title: string;
    Icon: typeof LayoutGrid;
  }> = [
    { id: 'grid', label: 'Grid', title: 'Card Grid', Icon: LayoutGrid },
    { id: 'table', label: 'Table', title: 'Compact Table', Icon: List },
    { id: 'index', label: 'Index', title: 'Categorized Index', Icon: Columns3 },
  ];

  const pricingDisabled = typeFilter === 'prompt' || typeFilter === 'note';
  const activeCategoryAccent =
    selectedCategory !== 'All' ? getCategoryAccent(selectedCategory) : null;

  return (
    <div className="space-y-3">
      {/* Primary search field with inset Ask AI trigger (10px button + 4px pad = 14px outer) */}
      <form
        onSubmit={handleFormSubmit}
        className="flex items-stretch min-h-[44px] p-1 gap-1 bg-card border border-hairline-strong focus-within:border-ink rounded-[14px] transition-colors"
      >
        <div className="relative flex-1 min-w-0 flex items-center">
          <Search
            className="w-4 h-4 text-ink-muted ml-2.5 shrink-0 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search or ask AI…"
            aria-label="Search resources"
            className="w-full h-9 pl-2.5 pr-2 bg-transparent focus:outline-none text-sm text-ink placeholder:text-ink-muted rounded-[10px]"
          />

          {hasQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="motion-press pad-icon mr-1 inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-raised/75 rounded-[8px] shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : (
            <span
              aria-hidden="true"
              className="hidden sm:inline-block mr-2.5 text-[11px] font-mono text-ink-muted/65 shrink-0 pointer-events-none select-none"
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
          className={`motion-press pad-btn-sm inline-flex items-center gap-1.5 h-9 text-xs font-medium rounded-[10px] whitespace-nowrap shrink-0 ${
            aiActive
              ? 'bg-ink text-card cursor-pointer'
              : hasQuery && !aiSearching
                ? 'bg-raised/85 hover:bg-ink text-ink hover:text-card cursor-pointer'
                : 'bg-canvas text-ink-muted opacity-65 cursor-not-allowed'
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

      {/* Unified Filter & View Row (Category Dropdown + Type + Pricing + Grid/Table/Index) */}
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 pt-0.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 w-full sm:w-auto">
          {/* Universal Category Dropdown (replaces left sidebar across all views) */}
          <div className="relative w-full sm:w-auto sm:min-w-[192px]">
            <label htmlFor="directory-category-select" className="sr-only">
              Filter by category
            </label>
            {activeCategoryAccent && (
              <span
                aria-hidden="true"
                style={{ backgroundColor: activeCategoryAccent.hex }}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full"
              />
            )}
            <select
              id="directory-category-select"
              value={selectedCategory}
              onChange={(e) => onCategoryChange(e.target.value)}
              className={`w-full appearance-none h-10 sm:h-9 ${
                activeCategoryAccent ? 'pl-7' : 'pl-3.5'
              } pr-8 border focus:border-ink focus:outline-none rounded-[10px] text-xs transition-colors cursor-pointer ${
                activeCategoryAccent
                  ? activeCategoryAccent.mobileSelect
                  : 'bg-card border-hairline-strong text-ink hover:border-ink/40'
              }`}
            >
              <option value="All">All Categories ({totalCount})</option>
              {CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category} ({categoryCounts[category] ?? 0})
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-muted"
            />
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

          <div
            className="flex items-center gap-x-1 p-0.5 bg-raised/55 border border-hairline rounded-[10px] shrink-0"
            role="group"
            aria-label="Layout view"
          >
            {VIEW_OPTIONS.map(({ id, label, title, Icon }) => {
              const active = viewMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onViewModeChange(id)}
                  aria-pressed={active}
                  aria-label={`${label} view`}
                  title={title}
                  className={`motion-press pad-btn-xs inline-flex items-center gap-1 rounded-[8px] whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-card text-ink font-semibold shadow-[0_1px_3px_rgba(31,27,22,0.08)]'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

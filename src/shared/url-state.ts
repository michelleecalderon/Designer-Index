import { CATEGORIES, ITEM_TYPES, type ResourceItemType } from './constants.ts';
import {
  DEFAULT_SORT_OPTION,
  parseSortOption,
  type SortOption,
} from './sort.ts';

export type PricingFilter = 'All' | 'Free' | 'Freemium' | 'Paid';
export type TypeFilter = 'all' | ResourceItemType;
export type ViewMode = 'grid' | 'list' | 'table' | 'index';

export interface DirectoryUrlState {
  searchQuery: string;
  selectedCategory: string;
  typeFilter: TypeFilter;
  pricingFilter: PricingFilter;
  selectedTag: string | null;
  sortBy: SortOption;
  viewMode: ViewMode;
}

const VALID_PRICING_FILTERS: readonly PricingFilter[] = [
  'All',
  'Free',
  'Freemium',
  'Paid',
];

const VALID_VIEW_MODES: readonly ViewMode[] = ['grid', 'list', 'table', 'index'];

export function parseDirectoryUrlState(search: string): DirectoryUrlState {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);

  const rawQuery = params.get('q') ?? '';
  const searchQuery = rawQuery.slice(0, 200);

  const rawCategory = params.get('category');
  const selectedCategory =
    rawCategory && (CATEGORIES as readonly string[]).includes(rawCategory)
      ? rawCategory
      : 'All';

  const rawType = params.get('type');
  const typeFilter: TypeFilter =
    rawType && (ITEM_TYPES as readonly string[]).includes(rawType)
      ? (rawType as ResourceItemType)
      : 'all';

  const rawPricing = params.get('pricing');
  let pricingFilter: PricingFilter =
    rawPricing && (VALID_PRICING_FILTERS as readonly string[]).includes(rawPricing)
      ? (rawPricing as PricingFilter)
      : 'All';

  if (typeFilter === 'prompt' || typeFilter === 'note') {
    pricingFilter = 'All';
  }

  const rawTag = params.get('tag')?.trim().toLowerCase() ?? '';
  const selectedTag = rawTag && rawTag.length <= 40 ? rawTag : null;

  const sortBy = parseSortOption(params.get('sort'));

  const rawView = params.get('view');
  const viewMode: ViewMode =
    rawView && (VALID_VIEW_MODES as readonly string[]).includes(rawView)
      ? (rawView as ViewMode)
      : 'grid';

  return {
    searchQuery,
    selectedCategory,
    typeFilter,
    pricingFilter,
    selectedTag,
    sortBy,
    viewMode,
  };
}

export function serializeDirectoryUrlState(state: DirectoryUrlState): string {
  const params = new URLSearchParams();

  if (state.searchQuery.trim()) {
    params.set('q', state.searchQuery.trim().slice(0, 200));
  }
  if (state.selectedCategory && state.selectedCategory !== 'All') {
    params.set('category', state.selectedCategory);
  }
  if (state.typeFilter && state.typeFilter !== 'all') {
    params.set('type', state.typeFilter);
  }
  if (
    state.pricingFilter &&
    state.pricingFilter !== 'All' &&
    state.typeFilter !== 'prompt' &&
    state.typeFilter !== 'note'
  ) {
    params.set('pricing', state.pricingFilter);
  }
  if (state.selectedTag && state.selectedTag.trim()) {
    params.set('tag', state.selectedTag.trim().toLowerCase());
  }
  if (state.sortBy !== DEFAULT_SORT_OPTION) {
    params.set('sort', state.sortBy);
  }
  if (state.viewMode !== 'grid') {
    params.set('view', state.viewMode);
  }

  const query = params.toString();
  return query ? `?${query}` : '';
}

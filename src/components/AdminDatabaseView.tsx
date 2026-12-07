import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  Eye,
  Globe,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  CATEGORIES,
  PRICING_OPTIONS,
  type ResourceCategory,
  type ResourceItem,
  type ResourceItemType,
  type ResourcePricing,
} from '../shared/constants.ts';
import type {
  CsvDuplicateMode,
  CsvImportRowError,
} from '../shared/csv.ts';
import { SORT_OPTIONS, SORT_OPTION_META, sortResources, type SortOption } from '../shared/sort.ts';
import { getCategoryAccent } from '../shared/theme.ts';
import type { ValidatedBulkAction, ValidatedQuickResourcePatch } from '../shared/validation.ts';
import { triggerHaptic } from '../utils/haptics.ts';
import { getHostname, getRepoDisplayLabel, getSafeHref } from '../utils/url.ts';
import { StyledSelect, type StyledSelectOption } from './StyledSelect.tsx';
import { ThemeSwitch } from './ThemeSwitch.tsx';
import { AuroraBackground } from './ui/aurora-background.tsx';

type VisibilityFilter = 'all' | 'public' | 'private';
type AdminTypeFilter = 'all' | ResourceItemType;

const ADMIN_PAGE_SIZES = [25, 50, 100] as const;

interface AdminDatabaseViewProps {
  resources: ResourceItem[];
  loading: boolean;
  loadError: string | null;
  actionError: string | null;
  exportingCsv: boolean;
  importingCsv: boolean;
  duplicateMode: CsvDuplicateMode;
  onDuplicateModeChange: (mode: CsvDuplicateMode) => void;
  importSummary: {
    fileName: string;
    totalRows: number;
    created: number;
    updated: number;
    duplicatesSkipped?: number;
    skipped: number;
    duplicateMode?: CsvDuplicateMode;
    errors: CsvImportRowError[];
  } | null;
  onDismissImportSummary: () => void;
  onDismissActionError: () => void;
  onRetryLoad: () => void;
  onNavigateHome: () => void;
  onAddResource: () => void;
  onEditResource: (item: ResourceItem) => void;
  onInspectResource: (item: ResourceItem, triggerEl?: HTMLElement | null) => void;
  onQuickUpdate: (
    id: number,
    patch: ValidatedQuickResourcePatch & { resetUsage?: boolean }
  ) => Promise<void>;
  onDeleteResource: (id: number) => Promise<void>;
  onBulkAction: (action: ValidatedBulkAction) => Promise<void>;
  onDownloadCsv: () => Promise<void>;
  onImportCsvFile: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
}

const TYPE_OPTIONS: StyledSelectOption[] = [
  { value: 'all', label: 'All Types' },
  { value: 'link', label: 'Links' },
  { value: 'repo', label: 'Repositories' },
  { value: 'prompt', label: 'Prompts' },
  { value: 'note', label: 'Notes' },
];

function formatShortDate(raw: string | null | undefined): string {
  if (!raw) return '—';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: '2-digit',
  });
}

function getTypeLabel(item: ResourceItem): string {
  if (item.meta?.kind === 'palette') return 'Palette';
  if (item.meta?.kind === 'font_pairing') return 'Fonts';
  if (item.meta?.kind === 'component') return 'Component';
  if (item.itemType === 'repo') return 'Repo';
  if (item.itemType === 'prompt') return 'Prompt';
  if (item.itemType === 'note') return 'Note';
  return 'Link';
}

/**
 * Admin-only backend database viewer & editor console (/admin) supporting full
 * search, visibility/category/type filtering, inline field updates, multi-row
 * bulk mutations, full modal editing, and CSV backup export/import.
 */
export function AdminDatabaseView({
  resources,
  loading,
  loadError,
  actionError,
  exportingCsv,
  importingCsv,
  duplicateMode,
  onDuplicateModeChange,
  importSummary,
  onDismissImportSummary,
  onDismissActionError,
  onRetryLoad,
  onNavigateHome,
  onAddResource,
  onEditResource,
  onInspectResource,
  onQuickUpdate,
  onDeleteResource,
  onBulkAction,
  onDownloadCsv,
  onImportCsvFile,
}: AdminDatabaseViewProps) {
  const {
    user,
    isAdmin,
    adminConfigured,
    authLoading,
    authError,
    signInWithGoogle,
    signOut,
  } = useAuth();

  const [query, setQuery] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<VisibilityFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<AdminTypeFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(50);

  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkConfirmDelete, setBulkConfirmDelete] = useState(false);
  const [bulkCategoryTarget, setBulkCategoryTarget] = useState<ResourceCategory>(
    CATEGORIES[0]
  );

  const [pendingRowIds, setPendingRowIds] = useState<Set<number>>(new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const csvFileInputRef = useRef<HTMLInputElement | null>(null);

  // Drop selected IDs that no longer exist after deletions/imports
  useEffect(() => {
    const valid = new Set(resources.map((r) => r.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<number>();
      for (const id of prev) {
        if (valid.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [resources]);

  const stats = useMemo(() => {
    let publicCount = 0;
    let privateCount = 0;
    let totalOpens = 0;
    for (const row of resources) {
      if (row.isPublic) publicCount += 1;
      else privateCount += 1;
      totalOpens += row.usageCount ?? 0;
    }
    return {
      total: resources.length,
      publicCount,
      privateCount,
      totalOpens,
    };
  }, [resources]);

  const categoryOptions = useMemo<StyledSelectOption[]>(
    () => [
      { value: 'All', label: 'All Categories', metaText: String(resources.length) },
      ...CATEGORIES.map((category) => ({
        value: category,
        label: category,
        dotColor: getCategoryAccent(category).color,
        metaText: String(
          resources.filter((item) => item.category === category).length
        ),
      })),
    ],
    [resources]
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

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = resources.filter((item) => {
      if (visibilityFilter === 'public' && !item.isPublic) return false;
      if (visibilityFilter === 'private' && item.isPublic) return false;
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (typeFilter === 'repo') {
        if (item.itemType !== 'repo' && !item.repoUrl) return false;
      } else if (typeFilter !== 'all' && item.itemType !== typeFilter) {
        return false;
      }

      if (!q) return true;
      const idToken = `#${item.id}`;
      const haystack = [
        String(item.id),
        idToken,
        item.title,
        item.description,
        item.category,
        item.itemType,
        item.pricing,
        item.url ?? '',
        item.repoUrl ?? '',
        item.tags.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    return sortResources(matches, sortBy);
  }, [categoryFilter, query, resources, sortBy, typeFilter, visibilityFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIndex = (safePage - 1) * pageSize;
  const pagedRows = useMemo(
    () => filteredRows.slice(pageStartIndex, pageStartIndex + pageSize),
    [filteredRows, pageSize, pageStartIndex]
  );

  // Reset to page 1 when filters, sort, or page size change
  useEffect(() => {
    setCurrentPage(1);
  }, [query, visibilityFilter, categoryFilter, typeFilter, sortBy, pageSize]);

  const allPagedSelected =
    pagedRows.length > 0 &&
    pagedRows.every((row) => selectedIds.has(row.id));

  const toggleSelectAllPaged = () => {
    triggerHaptic('tick');
    setBulkConfirmDelete(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPagedSelected) {
        for (const row of pagedRows) next.delete(row.id);
      } else {
        for (const row of pagedRows) next.add(row.id);
      }
      return next;
    });
  };

  const toggleRowSelected = (id: number) => {
    triggerHaptic('tick');
    setBulkConfirmDelete(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runRowMutation = async (id: number, fn: () => Promise<void>) => {
    setPendingRowIds((prev) => new Set(prev).add(id));
    try {
      await fn();
      triggerHaptic('success');
    } finally {
      setPendingRowIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const runBulk = async (action: ValidatedBulkAction) => {
    setBulkBusy(true);
    try {
      await onBulkAction(action);
      triggerHaptic('success');
      setBulkConfirmDelete(false);
      if (action.action === 'delete') {
        setSelectedIds(new Set());
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const handleAdminSignIn = async () => {
    setSigningIn(true);
    await signInWithGoogle();
    setSigningIn(false);
  };

  const hasActiveFilters =
    query.trim() !== '' ||
    visibilityFilter !== 'all' ||
    categoryFilter !== 'All' ||
    typeFilter !== 'all' ||
    sortBy !== 'newest';

  const resetFilters = () => {
    setQuery('');
    setVisibilityFilter('all');
    setCategoryFilter('All');
    setTypeFilter('all');
    setSortBy('newest');
  };

  if (authLoading) {
    return (
      <AuroraBackground className="min-h-screen">
        <div className="archive-shell py-8 space-y-5">
          <div className="h-12 w-full rounded-[14px] bg-card border border-hairline animate-pulse" />
          <div className="h-64 w-full rounded-[18px] bg-card border border-hairline animate-pulse" />
        </div>
      </AuroraBackground>
    );
  }

  if (!isAdmin) {
    const deniedMessage =
      authError ??
      (user && !isAdmin
        ? !adminConfigured
          ? 'Admin access is locked because ADMIN_UID or ADMIN_EMAIL is not configured on the server.'
          : `Signed in as ${user.email ?? 'this account'}, which does not match the authorized admin account.`
        : null);

    return (
      <AuroraBackground className="flex flex-col items-center justify-center px-6 py-12">
        <div className="fixed top-4 right-4 sm:top-6 sm:right-6 z-20">
          <ThemeSwitch />
        </div>
        <div className="w-full max-w-md glass-surface bg-card border border-hairline rounded-[24px] p-7">
          <div className="flex items-center gap-2 text-xs font-medium text-ink-muted pb-3 mb-4 border-b border-hairline">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Admin Database</span>
          </div>

          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink mb-2">
            Admin Sign-In Required
          </h1>
          <p className="text-sm text-ink-secondary leading-relaxed mb-5">
            The backend database viewer and editor is restricted to the authorized curator account.
          </p>

          {deniedMessage && (
            <div
              role="alert"
              className="mb-5 p-3 rounded-[12px] bg-danger/8 border border-danger/30 text-xs text-danger leading-relaxed"
            >
              {deniedMessage}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => void handleAdminSignIn()}
              disabled={signingIn}
              className="motion-press pad-btn-md w-full min-h-[44px] text-sm font-medium bg-ink text-card-solid rounded-[10px] hover:bg-ink-secondary disabled:opacity-50 cursor-pointer"
            >
              {signingIn ? 'Signing in…' : 'Continue with Google'}
            </button>

            {user && (
              <button
                type="button"
                onClick={signOut}
                className="motion-press pad-btn-md w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink border border-hairline-strong bg-card rounded-[10px] hover:bg-raised/60 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign out ({user.email || user.uid})</span>
              </button>
            )}

            <button
              type="button"
              onClick={onNavigateHome}
              className="motion-press pad-btn-sm w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink rounded-[10px] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Curated Index</span>
            </button>
          </div>
        </div>
      </AuroraBackground>
    );
  }

  const selectedArray = Array.from(selectedIds);

  return (
    <AuroraBackground className="min-h-screen">
      <div className="archive-shell pb-16">
        {/* Top Console Masthead */}
        <header className="py-4 border-b border-hairline flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onNavigateHome}
              className="motion-press glass-control pad-btn-sm inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium text-ink-secondary hover:text-ink border border-hairline bg-card hover:bg-raised/60 rounded-[10px] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Index</span>
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <Database className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
              <h1 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-ink whitespace-nowrap truncate">
                Database Console
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onAddResource}
              className="motion-press pad-btn-sm inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium bg-ink text-card-solid rounded-[10px] hover:bg-ink-secondary whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Resource</span>
            </button>

            <button
              type="button"
              onClick={() => void onDownloadCsv()}
              disabled={exportingCsv}
              className="motion-press glass-control pad-btn-sm inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium text-ink-secondary hover:text-ink border border-hairline bg-card hover:bg-raised/60 rounded-[10px] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-55"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{exportingCsv ? 'Exporting…' : 'Export CSV'}</span>
            </button>

            <button
              type="button"
              onClick={() => csvFileInputRef.current?.click()}
              disabled={importingCsv}
              className="motion-press glass-control pad-btn-sm inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium text-ink-secondary hover:text-ink border border-hairline bg-card hover:bg-raised/60 rounded-[10px] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-55"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{importingCsv ? 'Importing…' : 'Import CSV'}</span>
            </button>
            <input
              ref={csvFileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => void onImportCsvFile(e)}
              className="hidden"
              aria-hidden="true"
            />

            <button
              type="button"
              onClick={signOut}
              className="motion-press glass-control pad-btn-sm inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium text-ink-secondary hover:text-ink border border-hairline bg-card hover:bg-raised/60 rounded-[10px] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>

            <ThemeSwitch />
          </div>
        </header>

        <main className="mt-5 space-y-4">
          {/* Action & CSV Status Feedback */}
          {actionError && (
            <div
              role="alert"
              className="p-3.5 glass-surface bg-danger/8 border border-danger/25 rounded-[14px] flex items-center justify-between gap-3 text-xs text-danger"
            >
              <span>{actionError}</span>
              <button
                type="button"
                onClick={onDismissActionError}
                className="font-medium underline underline-offset-4 shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {importSummary && (
            <div
              role="status"
              className="p-4 glass-surface bg-card border border-hairline rounded-[16px] text-xs space-y-1.5"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="font-medium text-ink tabular-nums">
                  CSV imported ({importSummary.fileName}):{' '}
                  {importSummary.created} added · {importSummary.updated} updated
                  {(importSummary.duplicatesSkipped ?? 0) > 0
                    ? ` · ${importSummary.duplicatesSkipped} duplicates skipped`
                    : ''}
                  {importSummary.errors.length > 0
                    ? ` · ${importSummary.errors.length} ${importSummary.errors.length === 1 ? 'error' : 'errors'}`
                    : ''}
                </p>
                <button
                  type="button"
                  onClick={onDismissImportSummary}
                  className="text-ink-muted hover:text-ink font-medium underline underline-offset-4 cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
              {importSummary.errors.length > 0 && (
                <ul className="pt-1 space-y-1 text-danger max-h-28 overflow-y-auto">
                  {importSummary.errors.slice(0, 6).map((err) => (
                    <li key={`${err.row}-${err.error}`}>
                      Row {err.row}
                      {err.title ? ` (${err.title})` : ''}: {err.error}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Unboxed Tabular Summary & Duplicate Mode Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-hairline text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-ink-secondary tabular-nums">
              <span>
                <strong className="font-semibold text-ink">{stats.total}</strong>{' '}
                total rows
              </span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>
                <strong className="font-semibold text-ink">{stats.publicCount}</strong>{' '}
                public
              </span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>
                <strong className="font-semibold text-ink">{stats.privateCount}</strong>{' '}
                private drafts
              </span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>
                <strong className="font-semibold text-ink">{stats.totalOpens}</strong>{' '}
                recorded opens
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div
                role="group"
                aria-label="CSV duplicate handling mode"
                className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-muted"
              >
                <span className="whitespace-nowrap">On CSV duplicate:</span>
                <div className="inline-flex items-center h-7 p-0.5 bg-card border border-hairline rounded-[8px]">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('detent');
                      onDuplicateModeChange('skip');
                    }}
                    aria-pressed={duplicateMode === 'skip'}
                    className={`px-2 h-full rounded-[6px] text-[11px] whitespace-nowrap cursor-pointer transition-colors ${
                      duplicateMode === 'skip'
                        ? 'bg-raised text-ink font-semibold'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    Skip
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('detent');
                      onDuplicateModeChange('update');
                    }}
                    aria-pressed={duplicateMode === 'update'}
                    className={`px-2 h-full rounded-[6px] text-[11px] whitespace-nowrap cursor-pointer transition-colors ${
                      duplicateMode === 'update'
                        ? 'bg-raised text-ink font-semibold'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    Update
                  </button>
                </div>
              </div>

              <span className="text-[11.5px] text-ink-muted tabular-nums whitespace-nowrap">
                Showing {filteredRows.length} of {resources.length}
              </span>
            </div>
          </div>

          {/* Search & Admin Filter Controls */}
          <div className="relative z-30 space-y-2.5">
            <div className="glass-control flex items-center h-10 px-3 gap-2 bg-search hover:bg-search-hover focus-within:bg-search-focus border border-search-border focus-within:border-ink/25 rounded-[12px] transition-colors">
              <Search className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by #ID, title, URL, repo, description, or tag…"
                aria-label="Filter database records"
                className="w-full h-full bg-transparent focus:outline-none text-xs sm:text-[13px] text-ink placeholder:text-ink-muted"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear table search"
                  className="pad-icon text-ink-muted hover:text-ink rounded-[6px] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 min-w-0">
                {/* Visibility Segmented Filter */}
                <div
                  role="group"
                  aria-label="Filter by visibility"
                  className="col-span-2 sm:col-span-1 inline-flex items-center h-10 sm:h-9 p-1 bg-card border border-hairline rounded-[10px] shrink-0"
                >
                  {(['all', 'public', 'private'] as VisibilityFilter[]).map(
                    (vis) => {
                      const active = visibilityFilter === vis;
                      const label =
                        vis === 'all'
                          ? 'All'
                          : vis === 'public'
                            ? 'Public'
                            : 'Private';
                      return (
                        <button
                          key={vis}
                          type="button"
                          onClick={() => {
                            triggerHaptic('detent');
                            setVisibilityFilter(vis);
                          }}
                          aria-pressed={active}
                          className={`flex-1 sm:flex-none px-2.5 h-full rounded-[7px] text-xs whitespace-nowrap cursor-pointer transition-colors ${
                            active
                              ? 'bg-raised text-ink font-semibold'
                              : 'text-ink-secondary hover:text-ink'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    }
                  )}
                </div>

                <div className="min-w-0 sm:w-[190px]">
                  <StyledSelect
                    ariaLabel="Filter table by category"
                    value={categoryFilter}
                    onChange={setCategoryFilter}
                    options={categoryOptions}
                    triggerClassName="glass-control h-10 sm:h-9 px-3 border border-hairline bg-card hover:border-hairline-strong text-ink rounded-[10px] text-xs"
                    menuClassName="min-w-[236px]"
                  />
                </div>

                <div className="min-w-0 sm:w-[144px]">
                  <StyledSelect
                    ariaLabel="Filter table by type"
                    value={typeFilter}
                    onChange={(next) => setTypeFilter(next as AdminTypeFilter)}
                    options={TYPE_OPTIONS}
                    showTriggerMeta={false}
                    triggerClassName="glass-control h-10 sm:h-9 px-3 border border-hairline bg-card hover:border-hairline-strong text-ink rounded-[10px] text-xs"
                    menuAlign="right"
                    menuClassName="sm:left-0 sm:right-auto"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-xs font-medium text-ink-secondary hover:text-ink underline underline-offset-4 whitespace-nowrap cursor-pointer"
                  >
                    Reset filters
                  </button>
                )}
                <div className="w-[168px]">
                  <StyledSelect
                    ariaLabel="Sort table rows"
                    value={sortBy}
                    onChange={(next) => setSortBy(next as SortOption)}
                    options={sortOptions}
                    showTriggerMeta={false}
                    triggerClassName="glass-control h-10 sm:h-9 px-3 border border-hairline bg-card hover:border-hairline-strong text-ink rounded-[10px] text-xs"
                    menuAlign="right"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Bulk Action Bar (Visible When Rows Selected) */}
          {selectedArray.length > 0 && (
            <div
              role="region"
              aria-label="Bulk actions"
              className="glass-surface bg-card border border-ink/20 rounded-[14px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
            >
              <div className="flex items-center gap-2.5">
                <span className="font-semibold text-ink tabular-nums">
                  {selectedArray.length} selected
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds(new Set());
                    setBulkConfirmDelete(false);
                  }}
                  className="text-ink-muted hover:text-ink underline underline-offset-4 cursor-pointer"
                >
                  Clear
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() =>
                    void runBulk({
                      action: 'set_visibility',
                      ids: selectedArray,
                      isPublic: true,
                    })
                  }
                  className="motion-press pad-btn-xs inline-flex items-center gap-1 min-h-[32px] border border-hairline bg-raised/70 hover:bg-raised text-ink rounded-[8px] whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Globe className="w-3 h-3" aria-hidden="true" />
                  <span>Set Public</span>
                </button>

                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() =>
                    void runBulk({
                      action: 'set_visibility',
                      ids: selectedArray,
                      isPublic: false,
                    })
                  }
                  className="motion-press pad-btn-xs inline-flex items-center gap-1 min-h-[32px] border border-hairline bg-raised/70 hover:bg-raised text-ink rounded-[8px] whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  <span>Set Private</span>
                </button>

                <div className="inline-flex items-center gap-1">
                  <select
                    aria-label="Target category for bulk move"
                    value={bulkCategoryTarget}
                    disabled={bulkBusy}
                    onChange={(e) =>
                      setBulkCategoryTarget(e.target.value as ResourceCategory)
                    }
                    className="h-[32px] px-2 text-xs bg-card-solid text-ink border border-hairline rounded-[8px] cursor-pointer"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() =>
                      void runBulk({
                        action: 'set_category',
                        ids: selectedArray,
                        category: bulkCategoryTarget,
                      })
                    }
                    className="motion-press pad-btn-xs min-h-[32px] border border-hairline bg-raised/70 hover:bg-raised text-ink rounded-[8px] whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    Move
                  </button>
                </div>

                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() =>
                    void runBulk({
                      action: 'reset_usage',
                      ids: selectedArray,
                    })
                  }
                  className="motion-press pad-btn-xs inline-flex items-center gap-1 min-h-[32px] border border-hairline bg-raised/70 hover:bg-raised text-ink rounded-[8px] whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset Opens</span>
                </button>

                {bulkConfirmDelete ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() =>
                        void runBulk({
                          action: 'delete',
                          ids: selectedArray,
                        })
                      }
                      className="motion-press pad-btn-xs min-h-[32px] bg-danger text-white font-medium rounded-[8px] whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {bulkBusy
                        ? 'Deleting…'
                        : `Confirm Delete (${selectedArray.length})`}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setBulkConfirmDelete(false)}
                      className="pad-btn-xs min-h-[32px] text-ink-muted hover:text-ink cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => {
                      triggerHaptic('warning');
                      setBulkConfirmDelete(true);
                    }}
                    className="motion-press pad-btn-xs inline-flex items-center gap-1 min-h-[32px] border border-danger/35 text-danger hover:bg-danger/10 rounded-[8px] whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Error / Loading / Empty / Data Table */}
          {loadError ? (
            <div
              role="alert"
              className="p-5 glass-surface bg-card border border-danger/25 rounded-[16px] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <p className="text-xs text-danger">{loadError}</p>
              <button
                type="button"
                onClick={onRetryLoad}
                className="motion-press pad-btn-sm text-xs font-medium bg-ink text-card-solid rounded-[10px] whitespace-nowrap cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : loading ? (
            <div className="glass-surface bg-card border border-hairline rounded-[18px] p-4 space-y-2.5 animate-pulse">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="h-10 rounded-[8px] bg-raised/75" />
              ))}
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="glass-surface bg-card border border-hairline rounded-[18px] py-14 px-6 text-center space-y-3">
              <p className="text-sm font-medium text-ink">
                No database records match your filters
              </p>
              <p className="text-xs text-ink-secondary">
                {resources.length === 0
                  ? 'Add your first resource or import a CSV backup to populate the index.'
                  : 'Adjust the search query, visibility, category, or type filters above.'}
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="motion-press glass-control pad-btn-sm min-h-[38px] text-xs font-medium border border-hairline bg-card hover:bg-raised rounded-[10px] cursor-pointer"
                  >
                    Reset filters
                  </button>
                )}
                <button
                  type="button"
                  onClick={onAddResource}
                  className="motion-press pad-btn-sm min-h-[38px] text-xs font-medium bg-ink text-card-solid rounded-[10px] cursor-pointer"
                >
                  Add Resource
                </button>
              </div>
            </div>
          ) : (
            <div className="glass-surface bg-card border border-hairline rounded-[18px] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-hairline text-[11px] font-medium text-ink-muted bg-raised/35">
                      <th className="w-10 py-2.5 pl-3.5 pr-2">
                        <input
                          type="checkbox"
                          checked={allPagedSelected}
                          onChange={toggleSelectAllPaged}
                          aria-label="Select all rows on this page"
                          className="w-3.5 h-3.5 rounded accent-ink cursor-pointer"
                        />
                      </th>
                      <th className="py-2.5 px-2 whitespace-nowrap">ID</th>
                      <th className="py-2.5 px-2.5 min-w-[230px]">Resource</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">Visibility</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">Category</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">Pricing</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap text-right">Opens</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap text-right">Updated</th>
                      <th className="py-2.5 pl-2.5 pr-3.5 whitespace-nowrap text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {pagedRows.map((item) => {
                      const isRowPending = pendingRowIds.has(item.id);
                      const isSelected = selectedIds.has(item.id);
                      const isDeletingConfirm = confirmDeleteId === item.id;
                      const safeUrl = getSafeHref(item.url);
                      const safeRepo = getSafeHref(item.repoUrl);
                      const sourceHref = safeUrl ?? safeRepo;
                      const sourceLabel =
                        getHostname(item.url) || getRepoDisplayLabel(item.repoUrl);
                      const pricingLocked =
                        item.itemType === 'prompt' || item.itemType === 'note';

                      return (
                        <tr
                          key={item.id}
                          className={`transition-colors hover:bg-raised/45 ${
                            isSelected ? 'bg-raised/60' : ''
                          } ${isRowPending ? 'opacity-65' : ''}`}
                        >
                          <td className="py-2.5 pl-3.5 pr-2 align-middle">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleRowSelected(item.id)}
                              aria-label={`Select ${item.title}`}
                              className="w-3.5 h-3.5 rounded accent-ink cursor-pointer"
                            />
                          </td>

                          <td className="py-2.5 px-2 align-middle font-mono text-[11px] tabular-nums text-ink-muted whitespace-nowrap">
                            #{item.id}
                          </td>

                          <td className="py-2.5 px-2.5 align-middle max-w-[300px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <button
                                type="button"
                                onClick={(e) =>
                                  onInspectResource(item, e.currentTarget)
                                }
                                className="font-medium text-ink hover:underline underline-offset-4 truncate text-left cursor-pointer"
                              >
                                {item.title}
                              </button>
                              {sourceHref && (
                                <a
                                  href={sourceHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Open ${item.title} external link`}
                                  className="text-ink-muted hover:text-ink shrink-0"
                                >
                                  <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                                </a>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-ink-muted truncate mt-0.5">
                              <span>{getTypeLabel(item)}</span>
                              {sourceLabel && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate">{sourceLabel}</span>
                                </>
                              )}
                              {item.tags.length > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate">
                                    {item.tags
                                      .slice(0, 2)
                                      .map((t) => `#${t}`)
                                      .join(' ')}
                                  </span>
                                </>
                              )}
                            </div>
                          </td>

                          <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                            <button
                              type="button"
                              disabled={isRowPending}
                              onClick={() =>
                                void runRowMutation(item.id, () =>
                                  onQuickUpdate(item.id, {
                                    isPublic: !item.isPublic,
                                  })
                                )
                              }
                              aria-label={`Toggle visibility for ${item.title} (currently ${
                                item.isPublic ? 'Public' : 'Private'
                              })`}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-[7px] border text-[11.5px] font-medium cursor-pointer transition-colors disabled:opacity-50 ${
                                item.isPublic
                                  ? 'border-hairline bg-raised/45 text-ink hover:border-hairline-strong'
                                  : 'border-ink/25 bg-card-solid text-ink-secondary hover:text-ink'
                              }`}
                            >
                              {item.isPublic ? (
                                <>
                                  <Globe className="w-3 h-3 text-ink-muted" aria-hidden="true" />
                                  <span>Public</span>
                                </>
                              ) : (
                                <>
                                  <Lock className="w-3 h-3 text-ink-muted" aria-hidden="true" />
                                  <span>Private</span>
                                </>
                              )}
                            </button>
                          </td>

                          <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                            <select
                              aria-label={`Category for ${item.title}`}
                              value={item.category}
                              disabled={isRowPending}
                              onChange={(e) =>
                                void runRowMutation(item.id, () =>
                                  onQuickUpdate(item.id, {
                                    category: e.target.value as ResourceCategory,
                                  })
                                )
                              }
                              className="h-7 px-2 text-[11.5px] bg-card-solid text-ink border border-hairline hover:border-hairline-strong rounded-[7px] cursor-pointer disabled:opacity-50"
                            >
                              {CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                            <select
                              aria-label={`Pricing for ${item.title}`}
                              value={item.pricing}
                              disabled={isRowPending || pricingLocked}
                              onChange={(e) =>
                                void runRowMutation(item.id, () =>
                                  onQuickUpdate(item.id, {
                                    pricing: e.target.value as ResourcePricing,
                                  })
                                )
                              }
                              className="h-7 px-2 text-[11.5px] bg-card-solid text-ink border border-hairline hover:border-hairline-strong rounded-[7px] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              {PRICING_OPTIONS.map((option) => (
                                <option key={option} value={option}>
                                  {option}
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="py-2.5 px-2.5 align-middle text-right font-mono text-[11.5px] tabular-nums text-ink whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <span>{item.usageCount ?? 0}</span>
                              {(item.usageCount ?? 0) > 0 && (
                                <button
                                  type="button"
                                  disabled={isRowPending}
                                  onClick={() =>
                                    void runRowMutation(item.id, () =>
                                      onQuickUpdate(item.id, {
                                        resetUsage: true,
                                      })
                                    )
                                  }
                                  title="Reset opens counter"
                                  aria-label={`Reset opens for ${item.title}`}
                                  className="p-1 text-ink-muted hover:text-ink rounded-[5px] cursor-pointer disabled:opacity-40"
                                >
                                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </td>

                          <td className="py-2.5 px-2.5 align-middle text-right font-mono text-[11px] tabular-nums text-ink-muted whitespace-nowrap">
                            {formatShortDate(item.updatedAt)}
                          </td>

                          <td className="py-2.5 pl-2.5 pr-3.5 align-middle text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={(e) =>
                                  onInspectResource(item, e.currentTarget)
                                }
                                title="Preview detail view"
                                aria-label={`Inspect ${item.title}`}
                                className="p-1.5 text-ink-muted hover:text-ink hover:bg-raised rounded-[7px] cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onEditResource(item)}
                                title="Edit full resource"
                                aria-label={`Edit ${item.title}`}
                                className="p-1.5 text-ink-muted hover:text-ink hover:bg-raised rounded-[7px] cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>

                              {isDeletingConfirm ? (
                                <span className="inline-flex items-center gap-1 ml-1">
                                  <button
                                    type="button"
                                    disabled={isRowPending}
                                    onClick={() => {
                                      setConfirmDeleteId(null);
                                      void runRowMutation(item.id, () =>
                                        onDeleteResource(item.id)
                                      );
                                    }}
                                    aria-label={`Confirm delete ${item.title}`}
                                    className="px-2 py-1 text-[11px] font-medium bg-danger text-white rounded-[6px] cursor-pointer"
                                  >
                                    <Check className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    aria-label="Cancel delete"
                                    className="px-1.5 py-1 text-[11px] text-ink-muted hover:text-ink cursor-pointer"
                                  >
                                    <X className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isRowPending}
                                  onClick={() => {
                                    triggerHaptic('warning');
                                    setConfirmDeleteId(item.id);
                                  }}
                                  title="Delete resource"
                                  aria-label={`Delete ${item.title}`}
                                  className="p-1.5 text-ink-muted hover:text-danger hover:bg-danger/10 rounded-[7px] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Admin Table Pagination Footer */}
              <div className="px-3.5 py-2.5 border-t border-hairline bg-raised/25 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
                <div className="flex flex-wrap items-center gap-3 tabular-nums">
                  <span>
                    Rows {pageStartIndex + 1}–
                    {Math.min(pageStartIndex + pagedRows.length, filteredRows.length)}{' '}
                    of {filteredRows.length}
                  </span>
                  <label className="inline-flex items-center gap-1.5">
                    <span>Per page</span>
                    <select
                      aria-label="Rows per page"
                      value={pageSize}
                      onChange={(e) => {
                        triggerHaptic('detent');
                        setPageSize(Number(e.target.value));
                      }}
                      className="h-7 px-2 text-[11.5px] bg-card-solid text-ink border border-hairline rounded-[7px] cursor-pointer"
                    >
                      {ADMIN_PAGE_SIZES.map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => {
                      triggerHaptic('tick');
                      setCurrentPage((p) => Math.max(1, p - 1));
                    }}
                    className="motion-press inline-flex items-center gap-1 h-7 px-2.5 rounded-[7px] border border-hairline bg-card hover:bg-raised text-ink disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Prev</span>
                  </button>

                  <span className="font-mono text-[11.5px] tabular-nums text-ink px-1 whitespace-nowrap">
                    Page {safePage} / {totalPages}
                  </span>

                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => {
                      triggerHaptic('tick');
                      setCurrentPage((p) => Math.min(totalPages, p + 1));
                    }}
                    className="motion-press inline-flex items-center gap-1 h-7 px-2.5 rounded-[7px] border border-hairline bg-card hover:bg-raised text-ink disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </AuroraBackground>
  );
}

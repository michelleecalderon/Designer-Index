/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  LogOut,
  Plus,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  DirectoryToolbar,
  type PricingFilter,
  type TypeFilter,
  type ViewMode,
} from './components/DirectoryToolbar.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import {
  MOST_USED_MAX_ITEMS,
  MostUsedCarousel,
} from './components/MostUsedCarousel.tsx';
import { ResourceCard } from './components/ResourceCard.tsx';
import type { ClassifiedDraft, ResourceFormValues } from './components/ResourceModal.tsx';
import { ThemeSwitch } from './components/ThemeSwitch.tsx';
import { AuroraBackground } from './components/ui/aurora-background.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ThemeProvider } from './context/ThemeContext.tsx';
import type { ResourceItem, ResourceMeta } from './shared/constants.ts';
import {
  MAX_CSV_IMPORT_BYTES,
  type CsvDuplicateMode,
  type CsvImportRowError,
} from './shared/csv.ts';
import {
  DEFAULT_SORT_OPTION,
  selectMostUsedResources,
  sortResources,
  type SortOption,
} from './shared/sort.ts';
import { normalizeTags } from './shared/tags.ts';
import { getCategoryAccent } from './shared/theme.ts';
import {
  parseDirectoryUrlState,
  serializeDirectoryUrlState,
} from './shared/url-state.ts';
import {
  sanitizeResourceMeta,
  type ValidatedBulkAction,
  type ValidatedQuickResourcePatch,
} from './shared/validation.ts';
import { triggerHaptic } from './utils/haptics.ts';
import {
  fetchBlobWithTimeout,
  fetchJsonWithTimeout,
  HttpError,
  isAbortError,
} from './utils/http.ts';

const AdminDatabaseView = lazy(() =>
  import('./components/AdminDatabaseView.tsx').then((m) => ({
    default: m.AdminDatabaseView,
  }))
);
const LoginView = lazy(() =>
  import('./components/LoginView.tsx').then((m) => ({ default: m.LoginView }))
);
const ResourceCategoryGrid = lazy(() =>
  import('./components/ResourceCategoryGrid.tsx').then((m) => ({
    default: m.ResourceCategoryGrid,
  }))
);
const ResourceDetailModal = lazy(() =>
  import('./components/ResourceDetailModal.tsx').then((m) => ({
    default: m.ResourceDetailModal,
  }))
);
const ResourceModal = lazy(() =>
  import('./components/ResourceModal.tsx').then((m) => ({
    default: m.ResourceModal,
  }))
);
const ResourceList = lazy(() =>
  import('./components/ResourceList.tsx').then((m) => ({
    default: m.ResourceList,
  }))
);
const ResourceTable = lazy(() =>
  import('./components/ResourceTable.tsx').then((m) => ({
    default: m.ResourceTable,
  }))
);

function ViewLoadingFallback() {
  return (
    <div className="mt-5 glass-surface bg-card border border-hairline rounded-[24px] p-8 text-center text-xs text-ink-muted">
      Loading view…
    </div>
  );
}

const DIRECTORY_PAGE_SIZE = 48;

function DirectoryApp() {
  const { isAdmin, authLoading, getToken, signOut } = useAuth();

  const [initialUrlState] = useState(() =>
    parseDirectoryUrlState(window.location.search)
  );

  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>(
    initialUrlState.searchQuery
  );
  const [typeFilter, setTypeFilter] = useState<TypeFilter>(
    initialUrlState.typeFilter
  );
  const [pricingFilter, setPricingFilter] = useState<PricingFilter>(
    initialUrlState.pricingFilter
  );
  const [selectedCategory, setSelectedCategory] = useState<string>(
    initialUrlState.selectedCategory
  );
  const [selectedTag, setSelectedTag] = useState<string | null>(
    initialUrlState.selectedTag
  );
  const [viewMode, setViewMode] = useState<ViewMode>(initialUrlState.viewMode);
  const [sortBy, setSortBy] = useState<SortOption>(initialUrlState.sortBy);
  const [visibleLimit, setVisibleLimit] = useState<number>(DIRECTORY_PAGE_SIZE);

  // Grounded AI semantic search state (with automatic keyword fallback notice)
  const [aiMatchedIds, setAiMatchedIds] = useState<number[] | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiSearching, setAiSearching] = useState(false);
  const [aiFallbackNote, setAiFallbackNote] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ResourceItem | null>(null);
  const [inspectingItem, setInspectingItem] = useState<ResourceItem | null>(null);
  const [inspectOrderIds, setInspectOrderIds] = useState<number[]>([]);

  const [exportingCsv, setExportingCsv] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const [duplicateMode, setDuplicateMode] = useState<CsvDuplicateMode>('skip');
  const [importSummary, setImportSummary] = useState<{
    fileName: string;
    totalRows: number;
    created: number;
    updated: number;
    duplicatesSkipped: number;
    skipped: number;
    duplicateMode: CsvDuplicateMode;
    errors: CsvImportRowError[];
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const inspectTriggerRef = useRef<HTMLElement | null>(null);
  const latestCarouselIdsRef = useRef<number[]>([]);
  const latestDirectoryIdsRef = useRef<number[]>([]);
  const csvFileInputRef = useRef<HTMLInputElement | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const fetchSeqRef = useRef(0);
  const searchAbortRef = useRef<AbortController | null>(null);
  const wasAdminRef = useRef(false);

  const trackResourceUsage = useCallback(
    (item: ResourceItem) => {
      const nowIso = new Date().toISOString();
      setResources((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? {
                ...row,
                usageCount: (row.usageCount ?? 0) + 1,
                lastUsedAt: nowIso,
              }
            : row
        )
      );

      void (async () => {
        try {
          const headers: Record<string, string> = {};
          if (isAdmin) {
            const token = await getToken();
            if (token) {
              headers.Authorization = `Bearer ${token}`;
            }
          }
          const updated = await fetchJsonWithTimeout<{
            id: number;
            usageCount: number;
            lastUsedAt: string | null;
          }>(`/api/resources/${item.id}/use`, {
            method: 'POST',
            headers,
            keepalive: true,
            timeoutMs: 8_000,
          });
          if (typeof updated?.usageCount === 'number') {
            setResources((prev) =>
              prev.map((row) =>
                row.id === item.id
                  ? {
                      ...row,
                      usageCount: Math.max(row.usageCount ?? 0, updated.usageCount),
                      lastUsedAt: updated.lastUsedAt ?? row.lastUsedAt,
                    }
                  : row
              )
            );
          }
        } catch {
          // Usage tracking is non-blocking; local UI stays responsive on transient errors.
        }
      })();
    },
    [getToken, isAdmin]
  );

  const openInspectOverlay = useCallback(
    (
      item: ResourceItem,
      triggerEl?: HTMLElement | null,
      source: 'carousel' | 'directory' = 'directory'
    ) => {
      inspectTriggerRef.current =
        triggerEl ?? (document.activeElement as HTMLElement | null);
      const snapshot =
        source === 'carousel'
          ? latestCarouselIdsRef.current
          : latestDirectoryIdsRef.current;
      setInspectOrderIds(
        snapshot.includes(item.id) ? [...snapshot] : [item.id]
      );
      triggerHaptic('open');
      setInspectingItem(item);
      trackResourceUsage(item);
    },
    [trackResourceUsage]
  );

  const openCarouselInspectOverlay = useCallback(
    (item: ResourceItem, triggerEl?: HTMLElement | null) => {
      openInspectOverlay(item, triggerEl, 'carousel');
    },
    [openInspectOverlay]
  );

  const closeInspectOverlay = useCallback((restoreFocus = true) => {
    setInspectingItem(null);
    setInspectOrderIds([]);
    if (restoreFocus) {
      const target = inspectTriggerRef.current;
      window.requestAnimationFrame(() => {
        if (target && target.isConnected) {
          target.focus();
        }
      });
    }
  }, []);

  const handleViewModeChange = useCallback((nextView: ViewMode) => {
    setViewMode(nextView);
  }, []);

  const handleSortChange = useCallback((nextSort: SortOption) => {
    setSortBy(nextSort);
  }, []);

  // Keep directory search & filter state cleanly synced to URL query parameters.
  useEffect(() => {
    if (pathname !== '/') return;
    const nextSearch = serializeDirectoryUrlState({
      searchQuery,
      selectedCategory,
      typeFilter,
      pricingFilter,
      selectedTag,
      sortBy,
      viewMode,
    });
    const currentTarget = `${window.location.pathname}${window.location.search}`;
    const nextTarget = `${pathname}${nextSearch}`;
    if (currentTarget !== nextTarget) {
      window.history.replaceState({}, '', nextTarget);
    }
  }, [
    pathname,
    pricingFilter,
    searchQuery,
    selectedCategory,
    selectedTag,
    sortBy,
    typeFilter,
    viewMode,
  ]);

  // Lock background scroll cleanly while either modal overlay is open.
  useEffect(() => {
    if (!inspectingItem && !modalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [inspectingItem, modalOpen]);

  useEffect(() => {
    const handlePopState = () => {
      setPathname(window.location.pathname);
      const restored = parseDirectoryUrlState(window.location.search);
      setSearchQuery(restored.searchQuery);
      setSelectedCategory(restored.selectedCategory);
      setTypeFilter(restored.typeFilter);
      setPricingFilter(restored.pricingFilter);
      setSelectedTag(restored.selectedTag);
      setViewMode(restored.viewMode);
      setSortBy(restored.sortBy);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if (
        event.key === 'Escape' &&
        document.activeElement === searchInputRef.current
      ) {
        searchAbortRef.current?.abort();
        setSearchQuery('');
        setAiMatchedIds(null);
        setAiSummary(null);
        setAiFallbackNote(null);
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const fetchResources = useCallback(
    async (withAdminAuth: boolean) => {
      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;
      const seq = ++fetchSeqRef.current;

      setResources((prev) => {
        if (prev.length === 0) setLoading(true);
        return prev;
      });
      setLoadError(null);

      try {
        const headers: Record<string, string> = {};
        if (withAdminAuth) {
          const token = await getToken();
          if (token) {
            headers.Authorization = `Bearer ${token}`;
          }
        }
        const data = await fetchJsonWithTimeout<{ items: ResourceItem[] }>(
          '/api/resources',
          {
            headers,
            signal: controller.signal,
            timeoutMs: 12_000,
          }
        );
        if (seq !== fetchSeqRef.current) return;
        setResources(Array.isArray(data.items) ? data.items : []);
      } catch (err) {
        if (isAbortError(err) || seq !== fetchSeqRef.current) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to load the directory right now.'
        );
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [getToken]
  );

  // Immediately fetch public resources on mount without waiting for Firebase Auth.
  useEffect(() => {
    void fetchResources(false);
    return () => {
      fetchAbortRef.current?.abort();
      searchAbortRef.current?.abort();
    };
  }, [fetchResources]);

  // Upgrade catalog silently once auth resolves as admin (or re-scope to public on sign-out).
  useEffect(() => {
    if (authLoading) return;
    if (isAdmin) {
      wasAdminRef.current = true;
      void fetchResources(true);
    } else if (wasAdminRef.current) {
      wasAdminRef.current = false;
      void fetchResources(false);
    }
  }, [authLoading, isAdmin, fetchResources]);

  const executeWithAdminToken = useCallback(
    async <T,>(run: (token: string) => Promise<T>): Promise<T> => {
      const token = await getToken();
      if (!token) {
        throw new Error('Your admin session has expired. Please sign in again.');
      }
      try {
        return await run(token);
      } catch (err) {
        if (err instanceof HttpError && err.status === 401) {
          const refreshed = await getToken(true);
          if (refreshed) {
            return await run(refreshed);
          }
        }
        throw err;
      }
    },
    [getToken]
  );

  const navigate = (to: string) => {
    if (window.location.pathname === to) return;
    window.history.pushState({}, '', to);
    setPathname(to);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    if (aiMatchedIds !== null || aiFallbackNote !== null) {
      searchAbortRef.current?.abort();
      setAiMatchedIds(null);
      setAiSummary(null);
      setAiFallbackNote(null);
    }
  };

  const clearAISearch = () => {
    searchAbortRef.current?.abort();
    setAiMatchedIds(null);
    setAiSummary(null);
    setAiFallbackNote(null);
  };

  const handleTriggerAISearch = async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setAiSearching(true);
    setAiFallbackNote(null);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (isAdmin) {
        const token = await getToken();
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
      }

      const data = await fetchJsonWithTimeout<{
        matchedIds?: number[];
        summary?: string;
      }>('/api/search', {
        method: 'POST',
        headers,
        body: JSON.stringify({ query: trimmed }),
        signal: controller.signal,
        timeoutMs: 15_000,
      });

      if (!Array.isArray(data.matchedIds)) {
        throw new Error('AI search returned an unexpected format.');
      }

      setAiMatchedIds(data.matchedIds);
      setAiSummary(data.summary ?? null);
    } catch (err) {
      if (isAbortError(err)) return;
      // Fall back cleanly to client-side keyword search while informing the user.
      setAiMatchedIds(null);
      setAiSummary(null);
      const reason =
        err instanceof Error && err.message
          ? err.message
          : 'AI search is temporarily unavailable.';
      setAiFallbackNote(`${reason} Showing local keyword matches instead.`);
    } finally {
      if (searchAbortRef.current === controller) {
        setAiSearching(false);
      }
    }
  };

  const handleTypeChange = (nextType: TypeFilter) => {
    setTypeFilter(nextType);
    // Prompts and notes typically use pricing "N/A"; clear pricing filter so they stay visible.
    if (nextType === 'prompt' || nextType === 'note') {
      setPricingFilter('All');
    }
  };

  const handleSaveResource = async (
    values: ResourceFormValues,
    editingId?: number
  ) => {
    setActionError(null);

    let rawMeta: ResourceMeta | null = null;
    if (values.metaKind === 'font_pairing') {
      rawMeta = {
        kind: 'font_pairing',
        source: values.fontSource,
        ...(values.fontStylesheetUrl.trim()
          ? { stylesheetUrl: values.fontStylesheetUrl.trim() }
          : {}),
        headingFont: values.headingFont,
        bodyFont: values.bodyFont,
        ...(values.fontAesthetic.trim()
          ? { aesthetic: values.fontAesthetic.trim() }
          : {}),
        ...(values.sampleText.trim()
          ? { sampleText: values.sampleText.trim() }
          : {}),
      };
    } else if (values.metaKind === 'palette') {
      rawMeta = {
        kind: 'palette',
        colors: values.paletteColors
          .split(/[\s,;]+/)
          .map((c) => c.trim())
          .filter(Boolean),
      };
    } else if (values.metaKind === 'component') {
      rawMeta = {
        kind: 'component',
        framework: values.componentFramework.trim() || 'Tailwind',
      };
    }

    const payload = {
      itemType: values.itemType,
      title: values.title,
      description: values.description,
      category: values.category,
      pricing: values.pricing,
      tags: normalizeTags(values.tags, 4),
      url: values.url.trim() || null,
      repoUrl: values.repoUrl.trim() || null,
      content: values.content.trim() || null,
      meta: sanitizeResourceMeta(rawMeta),
      isPublic: values.isPublic,
    };

    const endpoint = editingId
      ? `/api/resources/${editingId}`
      : '/api/resources';
    const method = editingId ? 'PATCH' : 'POST';

    const data = await executeWithAdminToken((token) =>
      fetchJsonWithTimeout<{ item: ResourceItem }>(endpoint, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
        timeoutMs: 12_000,
      })
    );

    if (!data.item) {
      throw new Error('Failed to save resource.');
    }

    if (editingId) {
      setResources((prev) =>
        prev.map((row) => (row.id === editingId ? data.item : row))
      );
    } else {
      setResources((prev) => [data.item, ...prev]);
    }
    triggerHaptic('success');
  };

  const handleDeleteResource = async (id: number) => {
    setActionError(null);
    try {
      await executeWithAdminToken((token) =>
        fetchJsonWithTimeout<{ deletedId: number }>(`/api/resources/${id}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          timeoutMs: 10_000,
        })
      );
      setResources((prev) => prev.filter((row) => row.id !== id));
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Could not delete that resource. Please try again.'
      );
    }
  };

  const handleQuickUpdateResource = async (
    id: number,
    patch: ValidatedQuickResourcePatch & { resetUsage?: boolean }
  ) => {
    setActionError(null);
    try {
      const data = await executeWithAdminToken((token) =>
        fetchJsonWithTimeout<{ item: ResourceItem }>(
          `/api/resources/${id}/quick`,
          {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(patch),
            timeoutMs: 10_000,
          }
        )
      );
      if (data.item) {
        setResources((prev) =>
          prev.map((row) => (row.id === id ? data.item : row))
        );
      }
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Could not update that resource. Please try again.'
      );
    }
  };

  const handleBulkResources = async (action: ValidatedBulkAction) => {
    setActionError(null);
    try {
      const data = await executeWithAdminToken((token) =>
        fetchJsonWithTimeout<{
          action: ValidatedBulkAction['action'];
          affectedCount: number;
          updatedItems?: ResourceItem[];
          deletedIds?: number[];
        }>('/api/resources/bulk', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(action),
          timeoutMs: 15_000,
        })
      );

      if (action.action === 'delete') {
        const removed = new Set(data.deletedIds ?? action.ids);
        setResources((prev) => prev.filter((row) => !removed.has(row.id)));
      } else if (Array.isArray(data.updatedItems) && data.updatedItems.length > 0) {
        const updatedById = new Map(
          data.updatedItems.map((item) => [item.id, item])
        );
        setResources((prev) =>
          prev.map((row) => updatedById.get(row.id) ?? row)
        );
      }
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Could not apply bulk changes. Please try again.'
      );
    }
  };

  const handleClassifyResource = async (input: string): Promise<ClassifiedDraft> => {
    const data = await executeWithAdminToken((token) =>
      fetchJsonWithTimeout<{ classified: ClassifiedDraft }>('/api/classify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ input }),
        timeoutMs: 18_000,
      })
    );

    if (!data.classified) {
      throw new Error('Could not auto-fill from this input.');
    }

    return data.classified;
  };

  const handleDownloadCsv = async () => {
    setActionError(null);
    setExportingCsv(true);
    try {
      const { blob, filename } = await executeWithAdminToken((token) =>
        fetchBlobWithTimeout('/api/resources/export', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          timeoutMs: 20_000,
        })
      );

      const fallbackName = `curated-index-backup-${new Date().toISOString().slice(0, 10)}.csv`;
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename || fallbackName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
      triggerHaptic('success');
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to download CSV backup right now.'
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const handleImportCsvFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setActionError(null);
    setImportSummary(null);

    if (file.size === 0) {
      setActionError('The selected CSV file is empty.');
      event.target.value = '';
      return;
    }

    if (file.size > MAX_CSV_IMPORT_BYTES) {
      setActionError('CSV file is too large (max 2 MB per import).');
      event.target.value = '';
      return;
    }

    setImportingCsv(true);
    try {
      const csvText = await file.text();
      const result = await executeWithAdminToken((token) =>
        fetchJsonWithTimeout<{
          totalRows: number;
          created: number;
          updated: number;
          duplicatesSkipped?: number;
          skipped: number;
          duplicateMode?: CsvDuplicateMode;
          errors: CsvImportRowError[];
        }>('/api/resources/import', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ csv: csvText, duplicateMode }),
          timeoutMs: 30_000,
        })
      );

      if (result.created > 0 || result.updated > 0) {
        await fetchResources(true);
      }

      setImportSummary({
        fileName: file.name,
        totalRows: result.totalRows,
        created: result.created,
        updated: result.updated,
        duplicatesSkipped: result.duplicatesSkipped ?? 0,
        skipped: result.skipped,
        duplicateMode: result.duplicateMode ?? duplicateMode,
        errors: Array.isArray(result.errors) ? result.errors : [],
      });
      triggerHaptic(
        Array.isArray(result.errors) && result.errors.length > 0
          ? 'warning'
          : 'success'
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to import CSV backup right now.'
      );
    } finally {
      setImportingCsv(false);
      event.target.value = '';
    }
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of resources) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, [resources]);

  const typeCounts = useMemo<Record<TypeFilter, number>>(() => {
    const counts: Record<TypeFilter, number> = {
      all: resources.length,
      link: 0,
      repo: 0,
      prompt: 0,
      note: 0,
    };
    for (const item of resources) {
      if (item.itemType === 'link') counts.link += 1;
      else if (item.itemType === 'prompt') counts.prompt += 1;
      else if (item.itemType === 'note') counts.note += 1;
      if (item.itemType === 'repo' || Boolean(item.repoUrl)) {
        counts.repo += 1;
      }
    }
    return counts;
  }, [resources]);

  const mostUsedResources = useMemo(
    () => selectMostUsedResources(resources, MOST_USED_MAX_ITEMS),
    [resources]
  );

  const activeInspectingItem = useMemo(
    () =>
      inspectingItem
        ? resources.find((row) => row.id === inspectingItem.id) ?? inspectingItem
        : null,
    [inspectingItem, resources]
  );

  const filteredResources = useMemo(() => {
    const aiRank =
      aiMatchedIds !== null
        ? new Map(aiMatchedIds.map((id, index) => [id, index]))
        : null;

    const normalizedQuery = searchQuery.trim().toLowerCase();

    const matches = resources.filter((item) => {
      if (typeFilter === 'repo') {
        if (item.itemType !== 'repo' && !item.repoUrl) {
          return false;
        }
      } else if (typeFilter !== 'all' && item.itemType !== typeFilter) {
        return false;
      }
      if (selectedCategory !== 'All' && item.category !== selectedCategory) {
        return false;
      }
      if (pricingFilter !== 'All' && item.pricing !== pricingFilter) {
        return false;
      }
      if (selectedTag && !item.tags.includes(selectedTag)) {
        return false;
      }

      if (aiRank !== null) {
        return aiRank.has(item.id);
      }

      if (!normalizedQuery) return true;

      let metaSearch = '';
      if (item.meta?.kind === 'font_pairing') {
        metaSearch = `${item.meta.headingFont} ${item.meta.bodyFont} ${item.meta.aesthetic ?? ''} ${item.meta.sampleText ?? ''}`;
      } else if (item.meta?.kind === 'palette') {
        metaSearch = item.meta.colors.join(' ');
      } else if (item.meta?.kind === 'component') {
        metaSearch = item.meta.framework;
      }

      const haystack = [
        item.title,
        item.description,
        item.category,
        item.pricing,
        item.tags.join(' '),
        item.content ?? '',
        item.url ?? '',
        item.repoUrl ?? '',
        metaSearch,
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(normalizedQuery);
    });

    if (aiRank !== null && sortBy === DEFAULT_SORT_OPTION) {
      return matches.sort(
        (a, b) => (aiRank.get(a.id) ?? 999) - (aiRank.get(b.id) ?? 999)
      );
    }

    return sortResources(matches, sortBy);
  }, [
    resources,
    typeFilter,
    selectedCategory,
    pricingFilter,
    selectedTag,
    searchQuery,
    aiMatchedIds,
    sortBy,
  ]);

  latestCarouselIdsRef.current = mostUsedResources.map((row) => row.id);
  latestDirectoryIdsRef.current = filteredResources.map((row) => row.id);

  useEffect(() => {
    setVisibleLimit(DIRECTORY_PAGE_SIZE);
  }, [
    searchQuery,
    typeFilter,
    pricingFilter,
    selectedCategory,
    selectedTag,
    sortBy,
    aiMatchedIds,
    viewMode,
  ]);

  const visibleResources = useMemo(
    () =>
      viewMode === 'index'
        ? filteredResources
        : filteredResources.slice(0, visibleLimit),
    [filteredResources, viewMode, visibleLimit]
  );

  const remainingVisibleCount = Math.max(
    0,
    filteredResources.length - visibleResources.length
  );

  const inspectList = useMemo(() => {
    if (!activeInspectingItem) return [];
    const resourceById = new Map(resources.map((row) => [row.id, row]));
    const resolved = inspectOrderIds
      .map((id) => resourceById.get(id))
      .filter((row): row is ResourceItem => Boolean(row));
    if (resolved.some((row) => row.id === activeInspectingItem.id)) {
      return resolved;
    }
    return [activeInspectingItem];
  }, [activeInspectingItem, inspectOrderIds, resources]);

  const inspectIndex = useMemo(() => {
    if (!activeInspectingItem) return -1;
    return inspectList.findIndex((row) => row.id === activeInspectingItem.id);
  }, [activeInspectingItem, inspectList]);

  const hasPrevInspect = inspectIndex > 0;
  const hasNextInspect =
    inspectIndex >= 0 && inspectIndex < inspectList.length - 1;

  const handleStepInspect = useCallback(
    (delta: -1 | 1) => {
      if (inspectIndex < 0) return;
      const target = inspectList[inspectIndex + delta];
      if (!target) return;
      triggerHaptic('step');
      setInspectingItem(target);
      trackResourceUsage(target);
    },
    [inspectIndex, inspectList, trackResourceUsage]
  );

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    typeFilter !== 'all' ||
    pricingFilter !== 'All' ||
    selectedCategory !== 'All' ||
    selectedTag !== null ||
    sortBy !== DEFAULT_SORT_OPTION ||
    aiMatchedIds !== null;

  const resetFilters = () => {
    triggerHaptic('tick');
    searchAbortRef.current?.abort();
    setSearchQuery('');
    setTypeFilter('all');
    setPricingFilter('All');
    setSelectedCategory('All');
    setSelectedTag(null);
    handleSortChange(DEFAULT_SORT_OPTION);
    clearAISearch();
  };

  if (pathname === '/login') {
    return (
      <ErrorBoundary onReset={() => navigate('/')}>
        <Suspense
          fallback={
            <div className="min-h-screen bg-canvas flex items-center justify-center text-xs text-ink-muted">
              Loading sign-in…
            </div>
          }
        >
          <LoginView onNavigateHome={() => navigate('/')} />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <>
      {pathname === '/admin' ? (
        <ErrorBoundary onReset={() => navigate('/')}>
          <Suspense
            fallback={
              <div className="min-h-screen bg-canvas flex items-center justify-center text-xs text-ink-muted">
                Loading database console…
              </div>
            }
          >
            <AdminDatabaseView
              resources={resources}
              loading={loading}
              loadError={loadError}
              actionError={actionError}
              exportingCsv={exportingCsv}
              importingCsv={importingCsv}
              duplicateMode={duplicateMode}
              onDuplicateModeChange={setDuplicateMode}
              importSummary={importSummary}
              onDismissImportSummary={() => setImportSummary(null)}
              onDismissActionError={() => setActionError(null)}
              onRetryLoad={() => void fetchResources(isAdmin)}
              onNavigateHome={() => navigate('/')}
              onAddResource={() => {
                setEditingItem(null);
                setModalOpen(true);
              }}
              onEditResource={(target) => {
                setEditingItem(target);
                setModalOpen(true);
              }}
              onInspectResource={(target, triggerEl) => {
                inspectTriggerRef.current =
                  triggerEl ?? (document.activeElement as HTMLElement | null);
                setInspectOrderIds(resources.map((row) => row.id));
                triggerHaptic('open');
                setInspectingItem(target);
              }}
              onQuickUpdate={handleQuickUpdateResource}
              onDeleteResource={handleDeleteResource}
              onBulkAction={handleBulkResources}
              onDownloadCsv={handleDownloadCsv}
              onImportCsvFile={handleImportCsvFile}
            />
          </Suspense>
        </ErrorBoundary>
      ) : (
        <AuroraBackground>
          <div className="archive-shell pb-16">
            {/* 1. Compact Masthead */}
            <header className="py-4 border-b border-hairline flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  resetFilters();
                  navigate('/');
                }}
                className="font-display text-lg sm:text-xl font-semibold tracking-tight text-ink whitespace-nowrap shrink-0 rounded-[2px]"
              >
                Curated Index
              </a>

              <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-2.5">
                <span className="text-xs tabular-nums text-ink-muted whitespace-nowrap mr-1">
                  {loading
                    ? 'Loading…'
                    : `${resources.length} ${resources.length === 1 ? 'resource' : 'resources'}`}
                </span>

                {isAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => navigate('/admin')}
                      className="motion-press glass-control pad-btn-sm inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium text-ink border border-hairline bg-card hover:bg-raised/60 rounded-[10px] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Database className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Database</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(null);
                        setModalOpen(true);
                      }}
                      className="motion-press pad-btn-sm inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium bg-ink text-card-solid rounded-[10px] hover:bg-ink-secondary whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Resource</span>
                    </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadCsv()}
                  disabled={exportingCsv}
                  aria-label="Download CSV backup"
                  className="motion-press glass-control pad-btn-sm inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium text-ink-secondary hover:text-ink border border-hairline bg-card hover:bg-raised/60 rounded-[10px] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-55"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{exportingCsv ? 'Exporting…' : 'Download CSV'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => csvFileInputRef.current?.click()}
                  disabled={importingCsv}
                  aria-label="Import CSV backup"
                  className="motion-press glass-control pad-btn-sm inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium text-ink-secondary hover:text-ink border border-hairline bg-card hover:bg-raised/60 rounded-[10px] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-55"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{importingCsv ? 'Importing…' : 'Import CSV'}</span>
                </button>
                <input
                  ref={csvFileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => void handleImportCsvFile(e)}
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
              </>
            )}

            <ThemeSwitch />
          </div>
        </header>

        {/* 2. Full-Width Directory Body directly below masthead */}
        <main className="mt-5 sm:mt-6 min-w-0">
          {/* Most-Used Compact Infinite Snap Carousel above Search Bar */}
          {!loadError && (
            <MostUsedCarousel
              items={mostUsedResources}
              loading={loading}
              selectedCategory={selectedCategory}
              onInspect={openCarouselInspectOverlay}
              onTrackVisit={trackResourceUsage}
            />
          )}

          {/* 3. Primary Search + Streamlined Category/Sort/Filters/View Row */}
          <DirectoryToolbar
            searchInputRef={searchInputRef}
            searchQuery={searchQuery}
            onSearchChange={handleSearchChange}
            onTriggerAISearch={handleTriggerAISearch}
            aiSearching={aiSearching}
            aiActive={aiMatchedIds !== null}
            typeFilter={typeFilter}
            onTypeChange={handleTypeChange}
            typeCounts={typeCounts}
            pricingFilter={pricingFilter}
            onPricingChange={setPricingFilter}
            viewMode={viewMode}
            onViewModeChange={handleViewModeChange}
            selectedCategory={selectedCategory}
            onCategoryChange={setSelectedCategory}
            sortBy={sortBy}
            onSortChange={handleSortChange}
            categoryCounts={categoryCounts}
            totalCount={resources.length}
          />

          {/* Action / Delete Error Banner */}
          {actionError && (
            <div
              role="alert"
              className="mt-4 flex items-center justify-between gap-3 px-4 py-2.5 rounded-[14px] bg-danger/8 border border-danger/30 text-xs text-danger"
            >
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="pad-icon text-danger hover:text-ink rounded-[8px] cursor-pointer"
                aria-label="Dismiss error message"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* CSV Backup Import Summary & Per-Row Error Report */}
          {importSummary && (
            <div
              role="status"
              className="mt-4 px-4 py-3 rounded-[14px] glass-surface bg-card border border-hairline text-xs text-ink"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  {importSummary.errors.length > 0 ? (
                    <AlertCircle
                      className="w-4 h-4 text-ink shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2
                      className="w-4 h-4 text-ink shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="font-medium text-ink">
                      Imported {importSummary.fileName}
                    </p>
                    <p className="mt-0.5 text-ink-secondary tabular-nums">
                      {importSummary.created} created · {importSummary.updated} updated
                      {importSummary.duplicatesSkipped > 0
                        ? ` · ${importSummary.duplicatesSkipped} duplicates skipped`
                        : ''}
                      {importSummary.errors.length > 0
                        ? ` · ${importSummary.errors.length} ${importSummary.errors.length === 1 ? 'error' : 'errors'}`
                        : ''}{' '}
                      ({importSummary.totalRows}{' '}
                      {importSummary.totalRows === 1 ? 'row' : 'rows'})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setImportSummary(null)}
                  className="pad-icon text-ink-muted hover:text-ink hover:bg-raised/75 rounded-[8px] shrink-0 cursor-pointer"
                  aria-label="Dismiss import summary"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {importSummary.errors.length > 0 && (
                <ul className="mt-2.5 pt-2.5 border-t border-hairline space-y-1 max-h-40 overflow-y-auto text-ink-secondary">
                  {importSummary.errors.map((err, index) => (
                    <li key={`${err.row}-${index}`} className="flex items-baseline gap-2">
                      <span className="font-mono text-[11px] tabular-nums text-danger shrink-0">
                        Row {err.row}
                      </span>
                      <span className="min-w-0">
                        {err.title ? (
                          <strong className="font-medium text-ink">{err.title}: </strong>
                        ) : null}
                        {err.error}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Grounded AI Search Fallback Notice */}
          {aiFallbackNote && (
            <div
              role="status"
              className="mt-4 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-[14px] glass-surface bg-card border border-hairline text-xs text-ink-secondary"
            >
              <span className="min-w-0 flex-1">{aiFallbackNote}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                {searchQuery.trim() && (
                  <button
                    type="button"
                    onClick={handleTriggerAISearch}
                    disabled={aiSearching}
                    className="pad-btn-xs inline-flex items-center gap-1 text-xs font-medium text-ink hover:bg-raised/75 rounded-[8px] whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Retry AI</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAiFallbackNote(null)}
                  className="pad-icon text-ink-muted hover:text-ink hover:bg-raised/75 rounded-[8px] cursor-pointer"
                  aria-label="Dismiss AI search notice"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {aiMatchedIds !== null && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-[14px] glass-surface bg-card border border-hairline text-xs text-ink-secondary">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-3.5 h-3.5 text-ink shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {aiSummary || `Matched ${filteredResources.length} stored items.`}
                </span>
              </div>
              <button
                type="button"
                onClick={clearAISearch}
                className="pad-btn-xs text-xs font-medium text-ink hover:bg-raised/75 rounded-[8px] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Exit AI search
              </button>
            </div>
          )}

          {/* Quiet Results Bar (shown cleanly when filtered or to indicate current scope) */}
          <div className="mt-5 pb-2.5 border-b border-hairline flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                {selectedCategory !== 'All' && (
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: getCategoryAccent(selectedCategory).hex }}
                    className="w-2 h-2 rounded-full shrink-0"
                  />
                )}
                <span
                  className={
                    selectedCategory === 'All'
                      ? 'font-medium text-ink-secondary'
                      : getCategoryAccent(selectedCategory).cardCategoryText
                  }
                >
                  {selectedCategory === 'All' ? 'All Categories' : selectedCategory}
                </span>
              </span>
              {selectedTag && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setSelectedTag(null)}
                    className="inline-flex items-center gap-1 font-medium text-ink hover:underline underline-offset-4 cursor-pointer"
                  >
                    <span>#{selectedTag}</span>
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="tabular-nums text-ink-muted">
                {filteredResources.length}{' '}
                {filteredResources.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-medium text-ink hover:underline underline-offset-4 cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>

          {/* Loading Skeleton (Responsive 4 / 3 / 2 / 1 Cards) */}
          {loading && (
            <div className="mt-5 grid grid-cols-1 min-[520px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {Array.from({ length: 8 }).map((_, index) => (
                <div
                  key={index}
                  className="min-h-[144px] glass-surface bg-card border border-hairline rounded-[22px] p-3.5 animate-pulse flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-2">
                    <div className="h-4 w-36 bg-raised rounded-[6px]" />
                    <div className="h-3 w-full bg-raised/75 rounded-[6px]" />
                    <div className="h-3 w-2/3 bg-raised/65 rounded-[6px]" />
                  </div>
                  <div className="pt-2 border-t border-hairline flex items-center justify-between">
                    <div className="h-3 w-24 bg-raised/80 rounded-[6px]" />
                    <div className="h-3 w-12 bg-raised/60 rounded-[6px]" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Load Error */}
          {!loading && loadError && (
            <div className="mt-5 glass-surface bg-card border border-hairline rounded-[24px] p-8 text-center">
              <p className="text-sm text-danger mb-4">{loadError}</p>
              <button
                type="button"
                onClick={() => void fetchResources(isAdmin)}
                className="motion-press pad-btn-md min-h-[42px] text-xs font-medium bg-ink text-card-solid rounded-[10px] hover:bg-ink-secondary cursor-pointer"
              >
                Try again
              </button>
            </div>
          )}

          {/* Empty State */}
          {!loading && !loadError && filteredResources.length === 0 && (
            <div className="mt-5 glass-surface bg-card border border-hairline rounded-[24px] p-10 text-center">
              <p className="text-sm font-medium text-ink mb-1">
                No matching resources
              </p>
              <p className="text-sm text-ink-muted mb-5">
                {aiMatchedIds === null && searchQuery.trim()
                  ? 'No exact keyword matches — press Enter or click Ask AI to search by meaning.'
                  : 'Try clearing your search or switching type, category, and pricing filters.'}
              </p>
              <div className="flex items-center justify-center gap-3">
                {aiMatchedIds === null && searchQuery.trim() && (
                  <button
                    type="button"
                    onClick={handleTriggerAISearch}
                    disabled={aiSearching}
                    className="motion-press pad-btn-md inline-flex items-center gap-1.5 min-h-[42px] text-xs font-medium bg-ink text-card-solid rounded-[10px] hover:bg-ink-secondary cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{aiSearching ? 'Searching…' : 'Ask AI'}</span>
                  </button>
                )}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="motion-press glass-control pad-btn-md min-h-[42px] text-xs font-medium text-ink border border-hairline bg-card rounded-[10px] hover:bg-raised cursor-pointer"
                  >
                    Reset filters
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Active Directory View: Grid, List, Table, or Index */}
          {!loading && !loadError && filteredResources.length > 0 && (
            <ErrorBoundary onReset={resetFilters}>
              {viewMode === 'list' ? (
                <div className="mt-5">
                  <Suspense fallback={<ViewLoadingFallback />}>
                    <ResourceList
                      items={visibleResources}
                      isAdmin={isAdmin}
                      selectedCategory={selectedCategory}
                      selectedTag={selectedTag}
                      onTagClick={(tag) =>
                        setSelectedTag((prev) => (prev === tag ? null : tag))
                      }
                      onInspect={openInspectOverlay}
                      onTrackVisit={trackResourceUsage}
                      onEdit={(target) => {
                        setEditingItem(target);
                        setModalOpen(true);
                      }}
                      onDelete={handleDeleteResource}
                    />
                  </Suspense>
                </div>
              ) : viewMode === 'table' ? (
                <div className="mt-4">
                  <Suspense fallback={<ViewLoadingFallback />}>
                    <ResourceTable
                      items={visibleResources}
                      isAdmin={isAdmin}
                      selectedCategory={selectedCategory}
                      selectedTag={selectedTag}
                      onTagClick={(tag) =>
                        setSelectedTag((prev) => (prev === tag ? null : tag))
                      }
                      onInspect={openInspectOverlay}
                      onTrackVisit={trackResourceUsage}
                      onEdit={(target) => {
                        setEditingItem(target);
                        setModalOpen(true);
                      }}
                      onDelete={handleDeleteResource}
                    />
                  </Suspense>
                </div>
              ) : viewMode === 'index' ? (
                <div className="mt-5">
                  <Suspense fallback={<ViewLoadingFallback />}>
                    <ResourceCategoryGrid
                      items={filteredResources}
                      onInspect={openInspectOverlay}
                    />
                  </Suspense>
                </div>
              ) : (
                <div className="mt-5 grid grid-cols-1 min-[520px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5">
                  {visibleResources.map((item) => (
                    <ResourceCard
                      key={item.id}
                      item={item}
                      isAdmin={isAdmin}
                      isCategoryHighlighted={
                        selectedCategory !== 'All' &&
                        selectedCategory === item.category
                      }
                      selectedTag={selectedTag}
                      onTagClick={(tag) =>
                        setSelectedTag((prev) => (prev === tag ? null : tag))
                      }
                      onInspect={openInspectOverlay}
                      onTrackVisit={trackResourceUsage}
                      onEdit={(target) => {
                        setEditingItem(target);
                        setModalOpen(true);
                      }}
                      onDelete={handleDeleteResource}
                    />
                  ))}
                </div>
              )}

              {remainingVisibleCount > 0 && viewMode !== 'index' && (
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs">
                  <span className="text-ink-muted tabular-nums">
                    Showing {visibleResources.length} of {filteredResources.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('detent');
                      setVisibleLimit((prev) => prev + DIRECTORY_PAGE_SIZE);
                    }}
                    className="motion-press glass-control pad-btn-sm min-h-[36px] font-medium text-ink border border-hairline bg-card hover:bg-raised/70 rounded-[10px] whitespace-nowrap cursor-pointer"
                  >
                    Show {Math.min(DIRECTORY_PAGE_SIZE, remainingVisibleCount)} more
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tick');
                      setVisibleLimit(filteredResources.length);
                    }}
                    className="pad-btn-xs text-ink-secondary hover:text-ink underline underline-offset-4 whitespace-nowrap cursor-pointer"
                  >
                    Show all ({filteredResources.length})
                  </button>
                </div>
              )}
            </ErrorBoundary>
          )}
        </main>
      </div>
    </AuroraBackground>
      )}

      {/* 6. Detail Overlay & Add/Edit Dialog */}
      {activeInspectingItem && (
        <ErrorBoundary onReset={() => closeInspectOverlay(false)}>
          <Suspense fallback={null}>
            <ResourceDetailModal
              item={activeInspectingItem}
              isAdmin={isAdmin}
              isCategoryHighlighted={
                selectedCategory !== 'All' &&
                selectedCategory === activeInspectingItem.category
              }
              selectedTag={selectedTag}
              positionLabel={
                inspectList.length > 1 && inspectIndex >= 0
                  ? `${inspectIndex + 1} / ${inspectList.length}`
                  : null
              }
              hasPrev={hasPrevInspect}
              hasNext={hasNextInspect}
              onPrev={() => handleStepInspect(-1)}
              onNext={() => handleStepInspect(1)}
              onClose={() => closeInspectOverlay(true)}
              onTagClick={(tag) =>
                setSelectedTag((prev) => (prev === tag ? null : tag))
              }
              onTrackVisit={trackResourceUsage}
              onEdit={(target) => {
                closeInspectOverlay(false);
                setEditingItem(target);
                setModalOpen(true);
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {modalOpen && (
        <ErrorBoundary
          onReset={() => {
            setModalOpen(false);
            setEditingItem(null);
          }}
        >
          <Suspense fallback={null}>
            <ResourceModal
              open={modalOpen}
              editingItem={editingItem}
              existingResources={resources}
              onClose={() => {
                setModalOpen(false);
                setEditingItem(null);
              }}
              onSave={handleSaveResource}
              onClassify={handleClassifyResource}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary fallbackTitle="Unable to display Curated Index">
      <ThemeProvider>
        <AuthProvider>
          <DirectoryApp />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

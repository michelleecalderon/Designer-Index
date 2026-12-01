/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LogOut, Plus, Sparkles, X } from 'lucide-react';
import {
  DirectoryToolbar,
  type PricingFilter,
  type TypeFilter,
  type ViewMode,
} from './components/DirectoryToolbar.tsx';
import { LoginView } from './components/LoginView.tsx';
import { ResourceCard } from './components/ResourceCard.tsx';
import { ResourceCategoryGrid } from './components/ResourceCategoryGrid.tsx';
import { ResourceDetailModal } from './components/ResourceDetailModal.tsx';
import {
  ResourceModal,
  type ClassifiedDraft,
  type ResourceFormValues,
} from './components/ResourceModal.tsx';
import { ResourceTable } from './components/ResourceTable.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import type { ResourceItem, ResourceMeta } from './shared/constants.ts';
import { normalizeTags } from './shared/tags.ts';
import { getCategoryAccent } from './shared/theme.ts';
import { sanitizeResourceMeta } from './shared/validation.ts';

function parseInitialViewMode(): ViewMode {
  const param = new URLSearchParams(window.location.search).get('view');
  if (param === 'table' || param === 'index' || param === 'grid') {
    return param;
  }
  return 'grid';
}

function DirectoryApp() {
  const { isAdmin, authLoading, getToken, signOut } = useAuth();

  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [pricingFilter, setPricingFilter] = useState<PricingFilter>('All');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(parseInitialViewMode);

  // Grounded AI semantic search state (triggered on Enter or "Ask AI")
  const [aiMatchedIds, setAiMatchedIds] = useState<number[] | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiSearching, setAiSearching] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ResourceItem | null>(null);
  const [inspectingItem, setInspectingItem] = useState<ResourceItem | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const inspectTriggerRef = useRef<HTMLElement | null>(null);

  const openInspectOverlay = useCallback(
    (item: ResourceItem, triggerEl?: HTMLElement | null) => {
      inspectTriggerRef.current =
        triggerEl ?? (document.activeElement as HTMLElement | null);
      setInspectingItem(item);
    },
    []
  );

  const closeInspectOverlay = useCallback((restoreFocus = true) => {
    setInspectingItem(null);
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
    const url = new URL(window.location.href);
    if (nextView === 'grid') {
      url.searchParams.delete('view');
    } else {
      url.searchParams.set('view', nextView);
    }
    window.history.replaceState({}, '', `${url.pathname}${url.search}`);
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setPathname(window.location.pathname);
      setViewMode(parseInitialViewMode());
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
        setSearchQuery('');
        setAiMatchedIds(null);
        setAiSummary(null);
        setAiError(null);
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const fetchResources = useCallback(async () => {
    if (authLoading) return;
    setLoading(true);
    setLoadError(null);
    try {
      const headers: Record<string, string> = {};
      if (isAdmin) {
        const token = await getToken();
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
      }
      const response = await fetch('/api/resources', { headers });
      if (!response.ok) {
        throw new Error('Could not load resources');
      }
      const data = (await response.json()) as { items: ResourceItem[] };
      setResources(data.items);
    } catch {
      setLoadError('Unable to load the directory right now.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, isAdmin, getToken]);

  useEffect(() => {
    void fetchResources();
  }, [fetchResources]);

  const navigate = (to: string) => {
    if (window.location.pathname === to) return;
    window.history.pushState({}, '', to);
    setPathname(to);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    if (aiMatchedIds !== null || aiError !== null) {
      setAiMatchedIds(null);
      setAiSummary(null);
      setAiError(null);
    }
  };

  const clearAISearch = () => {
    setAiMatchedIds(null);
    setAiSummary(null);
    setAiError(null);
  };

  const handleTriggerAISearch = async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;

    setAiSearching(true);
    setAiError(null);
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

      const response = await fetch('/api/search', {
        method: 'POST',
        headers,
        body: JSON.stringify({ query: trimmed }),
      });

      const data = (await response.json()) as {
        matchedIds?: number[];
        summary?: string;
        error?: string;
      };

      if (!response.ok || !Array.isArray(data.matchedIds)) {
        throw new Error(data.error || 'Could not complete AI search.');
      }

      setAiMatchedIds(data.matchedIds);
      setAiSummary(data.summary ?? null);
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to run AI search right now.'
      );
    } finally {
      setAiSearching(false);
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
    const token = await getToken();
    if (!token) {
      throw new Error('Your admin session has expired. Please sign in again.');
    }

    let rawMeta: ResourceMeta | null = null;
    if (values.metaKind === 'font_pairing') {
      rawMeta = {
        kind: 'font_pairing',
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

    const response = await fetch(endpoint, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = (await response.json()) as {
      item?: ResourceItem;
      error?: string;
    };

    if (!response.ok || !data.item) {
      throw new Error(data.error || 'Failed to save resource.');
    }

    if (editingId) {
      setResources((prev) =>
        prev.map((row) => (row.id === editingId ? data.item! : row))
      );
    } else {
      setResources((prev) => [data.item!, ...prev]);
    }
  };

  const handleDeleteResource = async (id: number) => {
    const token = await getToken();
    if (!token) return;

    const response = await fetch(`/api/resources/${id}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (response.ok) {
      setResources((prev) => prev.filter((row) => row.id !== id));
    }
  };

  const handleClassifyResource = async (input: string): Promise<ClassifiedDraft> => {
    const token = await getToken();
    if (!token) {
      throw new Error('Your admin session has expired. Please sign in again.');
    }

    const response = await fetch('/api/classify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ input }),
    });

    const data = (await response.json()) as {
      classified?: ClassifiedDraft;
      error?: string;
    };

    if (!response.ok || !data.classified) {
      throw new Error(data.error || 'Could not auto-fill from this input.');
    }

    return data.classified;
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

    if (aiRank !== null) {
      return matches.sort(
        (a, b) => (aiRank.get(a.id) ?? 999) - (aiRank.get(b.id) ?? 999)
      );
    }

    return matches;
  }, [
    resources,
    typeFilter,
    selectedCategory,
    pricingFilter,
    selectedTag,
    searchQuery,
    aiMatchedIds,
  ]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    typeFilter !== 'all' ||
    pricingFilter !== 'All' ||
    selectedCategory !== 'All' ||
    selectedTag !== null ||
    aiMatchedIds !== null;

  const resetFilters = () => {
    setSearchQuery('');
    setTypeFilter('all');
    setPricingFilter('All');
    setSelectedCategory('All');
    setSelectedTag(null);
    clearAISearch();
  };

  if (pathname === '/login') {
    return <LoginView onNavigateHome={() => navigate('/')} />;
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <div className="archive-shell pb-16">
        {/* 1. Compact Masthead */}
        <header className="py-4 border-b border-hairline flex items-center justify-between gap-4">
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

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs tabular-nums text-ink-muted whitespace-nowrap">
              {loading
                ? 'Loading…'
                : `${resources.length} ${resources.length === 1 ? 'resource' : 'resources'}`}
            </span>

            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingItem(null);
                    setModalOpen(true);
                  }}
                  className="motion-press pad-btn-sm inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium bg-ink text-card rounded-[10px] hover:bg-ink-secondary whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Resource</span>
                </button>
                <button
                  type="button"
                  onClick={signOut}
                  className="motion-press pad-btn-sm inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium text-ink-secondary hover:text-ink border border-hairline-strong bg-card hover:bg-raised/60 rounded-[10px] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* 2. Full-Width Directory Body directly below masthead */}
        <main className="mt-6 sm:mt-7 min-w-0">
          {/* 3. Primary Search + Category Dropdown + Type/Pricing/View Row */}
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
            categoryCounts={categoryCounts}
            totalCount={resources.length}
          />

            {/* Grounded AI Search Error or Active Summary */}
            {aiError && (
              <div
                role="alert"
                className="mt-4 flex items-center justify-between gap-3 px-4 py-2.5 rounded-[14px] bg-danger/8 border border-danger/30 text-xs text-danger"
              >
                <span>{aiError}</span>
                <button
                  type="button"
                  onClick={() => setAiError(null)}
                  className="pad-icon text-danger hover:text-ink rounded-[8px] cursor-pointer"
                  aria-label="Dismiss AI search error"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {aiMatchedIds !== null && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-[14px] bg-card border border-hairline-strong text-xs text-ink-secondary">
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

            {/* Loading Skeleton (Uniform 2-column 24px Cards / 8px inner previews) */}
            {loading && (
              <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4 auto-rows-fr">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div
                    key={index}
                    className="h-[212px] bg-card border border-hairline rounded-[24px] p-4 animate-pulse flex flex-col justify-between"
                  >
                    <div className="space-y-2.5">
                      <div className="h-4 w-44 bg-raised rounded-[6px]" />
                      <div className="h-3.5 w-3/4 bg-raised/75 rounded-[6px]" />
                    </div>
                    <div className="h-14 bg-raised/50 rounded-[8px]" />
                    <div className="pt-2 border-t border-hairline flex items-center justify-between">
                      <div className="h-3 w-28 bg-raised/80 rounded-[6px]" />
                      <div className="h-3 w-16 bg-raised/60 rounded-[6px]" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Load Error */}
            {!loading && loadError && (
              <div className="mt-5 bg-card border border-hairline rounded-[24px] p-8 text-center">
                <p className="text-sm text-danger mb-4">{loadError}</p>
                <button
                  type="button"
                  onClick={fetchResources}
                  className="motion-press pad-btn-md min-h-[42px] text-xs font-medium bg-ink text-card rounded-[10px] hover:bg-ink-secondary cursor-pointer"
                >
                  Try again
                </button>
              </div>
            )}

            {/* Empty State */}
            {!loading && !loadError && filteredResources.length === 0 && (
              <div className="mt-5 bg-card border border-hairline rounded-[24px] p-10 text-center">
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
                      className="motion-press pad-btn-md inline-flex items-center gap-1.5 min-h-[42px] text-xs font-medium bg-ink text-card rounded-[10px] hover:bg-ink-secondary cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{aiSearching ? 'Searching…' : 'Ask AI'}</span>
                    </button>
                  )}
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="motion-press pad-btn-md min-h-[42px] text-xs font-medium text-ink border border-hairline-strong bg-card rounded-[10px] hover:bg-raised cursor-pointer"
                    >
                      Reset filters
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Active Directory View: Grid (2-col), Table, or Index */}
            {!loading &&
              !loadError &&
              filteredResources.length > 0 &&
              (viewMode === 'table' ? (
                <div className="mt-4">
                  <ResourceTable
                    items={filteredResources}
                    isAdmin={isAdmin}
                    selectedCategory={selectedCategory}
                    selectedTag={selectedTag}
                    onTagClick={(tag) =>
                      setSelectedTag((prev) => (prev === tag ? null : tag))
                    }
                    onInspect={openInspectOverlay}
                    onEdit={(target) => {
                      setEditingItem(target);
                      setModalOpen(true);
                    }}
                    onDelete={handleDeleteResource}
                  />
                </div>
              ) : viewMode === 'index' ? (
                <div className="mt-5">
                  <ResourceCategoryGrid
                    items={filteredResources}
                    onInspect={openInspectOverlay}
                  />
                </div>
              ) : (
                <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4 auto-rows-fr">
                  {filteredResources.map((item) => (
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
                      onEdit={(target) => {
                        setEditingItem(target);
                        setModalOpen(true);
                      }}
                      onDelete={handleDeleteResource}
                    />
                  ))}
                </div>
              ))}
        </main>
      </div>

      {/* 6. Detail Overlay & Add/Edit Dialog */}
      <ResourceDetailModal
        item={inspectingItem}
        isAdmin={isAdmin}
        isCategoryHighlighted={
          Boolean(inspectingItem) &&
          selectedCategory !== 'All' &&
          selectedCategory === inspectingItem?.category
        }
        selectedTag={selectedTag}
        onClose={() => closeInspectOverlay(true)}
        onTagClick={(tag) =>
          setSelectedTag((prev) => (prev === tag ? null : tag))
        }
        onEdit={(target) => {
          closeInspectOverlay(false);
          setEditingItem(target);
          setModalOpen(true);
        }}
      />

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
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <DirectoryApp />
    </AuthProvider>
  );
}

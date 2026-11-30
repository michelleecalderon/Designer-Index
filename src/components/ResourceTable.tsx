import { useState, type MouseEvent } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Github,
  Lock,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { ResourceItem } from '../shared/constants.ts';
import { getCategoryAccent } from '../shared/theme.ts';
import { getHostname, getSafeHref } from '../utils/url.ts';

interface ResourceTableProps {
  items: ResourceItem[];
  isAdmin?: boolean;
  selectedCategory: string;
  selectedTag?: string | null;
  onTagClick?: (tag: string) => void;
  onInspect?: (item: ResourceItem) => void;
  onEdit?: (item: ResourceItem) => void;
  onDelete?: (id: number) => Promise<void>;
}

/**
 * Borderless-sided editorial index ledger with crisp horizontal rules,
 * responsive column visibility so actions never clip at 1440px, and mono index numbers.
 */
export function ResourceTable({
  items,
  isAdmin = false,
  selectedCategory,
  selectedTag = null,
  onTagClick,
  onInspect,
  onEdit,
  onDelete,
}: ResourceTableProps) {
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [copiedHexKey, setCopiedHexKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
  };

  const handleCopyContent = async (e: MouseEvent, item: ResourceItem) => {
    e.stopPropagation();
    if (!item.content) return;
    await copyText(item.content);
    setCopiedId(item.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === item.id ? null : prev));
    }, 1800);
  };

  const handleCopyHex = async (e: MouseEvent, itemId: number, hex: string) => {
    e.stopPropagation();
    await copyText(hex);
    const key = `${itemId}:${hex}`;
    setCopiedHexKey(key);
    window.setTimeout(() => {
      setCopiedHexKey((prev) => (prev === key ? null : prev));
    }, 1500);
  };

  const handleConfirmDelete = async (e: MouseEvent, id: number) => {
    e.stopPropagation();
    if (!onDelete) return;
    setDeletingId(id);
    try {
      await onDelete(id);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  const formatTypeLabel = (item: ResourceItem) => {
    if (item.meta?.kind === 'font_pairing') return 'Type';
    if (item.meta?.kind === 'palette') return 'Palette';
    if (item.meta?.kind === 'component') return item.meta.framework;
    if (item.itemType === 'repo') return 'Repo';
    if (item.itemType === 'prompt') return 'Prompt';
    if (item.itemType === 'note') return 'Note';
    return 'Link';
  };

  return (
    <div className="border-b border-hairline overflow-x-auto">
      <table className="w-full text-left border-collapse table-auto">
        <thead>
          <tr className="border-b border-hairline font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
            <th className="py-2.5 pr-3 w-9">#</th>
            <th className="py-2.5 px-2.5">Entry</th>
            <th className="py-2.5 px-2.5 whitespace-nowrap">Type</th>
            <th className="py-2.5 px-2.5 whitespace-nowrap hidden sm:table-cell">Category</th>
            <th className="py-2.5 px-2.5 whitespace-nowrap hidden md:table-cell">Pricing</th>
            <th className="py-2.5 px-2.5 hidden xl:table-cell">Tags</th>
            <th className="py-2.5 pl-2.5 text-right whitespace-nowrap">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline text-sm">
          {items.map((item, idx) => {
            const safeHref = getSafeHref(item.url);
            const safeRepoHref = getSafeHref(item.repoUrl);
            const primaryHref =
              item.itemType === 'repo'
                ? safeRepoHref ?? safeHref
                : safeHref ?? safeRepoHref;
            const hostname = getHostname(primaryHref);
            const isHighlighted =
              selectedCategory !== 'All' && selectedCategory === item.category;
            const categoryAccent = isHighlighted
              ? getCategoryAccent(item.category)
              : null;
            const canInspect =
              Boolean(item.meta) ||
              item.itemType === 'prompt' ||
              item.itemType === 'note';
            const rowIndex = String(idx + 1).padStart(2, '0');

            return (
              <tr
                key={item.id}
                onClick={() => {
                  if (canInspect) onInspect?.(item);
                }}
                className={`transition-colors ${
                  canInspect ? 'cursor-pointer hover:bg-raised/45' : 'hover:bg-raised/30'
                }`}
              >
                <td className="py-3 pr-3 font-mono text-[11px] tabular-nums text-ink-muted align-top">
                  {rowIndex}
                </td>

                <td className="py-3 px-2.5 max-w-[260px]">
                  <div className="flex items-center gap-2 min-w-0">
                    {!item.isPublic && (
                      <Lock
                        className="w-3.5 h-3.5 text-ink shrink-0"
                        aria-label="Private"
                      />
                    )}
                    {primaryHref && !canInspect ? (
                      <a
                        href={primaryHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-display font-semibold text-ink hover:underline underline-offset-4 decoration-ink-muted truncate"
                      >
                        <span className="truncate">{item.title}</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      </a>
                    ) : (
                      <span className="font-display font-semibold text-ink truncate">
                        {item.title}
                      </span>
                    )}
                  </div>

                  {item.meta?.kind === 'palette' ? (
                    <div className="mt-1.5 flex items-center gap-1.5">
                      {item.meta.colors.map((hex) => {
                        const key = `${item.id}:${hex}`;
                        return (
                          <button
                            key={hex}
                            type="button"
                            onClick={(e) => handleCopyHex(e, item.id, hex)}
                            title={copiedHexKey === key ? `Copied ${hex}` : `Copy ${hex}`}
                            aria-label={`Copy ${hex}`}
                            style={{ backgroundColor: hex }}
                            className="w-4 h-4 rounded-full border border-ink/15 hover:scale-110 transition-transform cursor-pointer shrink-0"
                          />
                        );
                      })}
                      {copiedHexKey?.startsWith(`${item.id}:`) && (
                        <span className="text-[11px] font-mono text-ink-muted">
                          Copied
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-ink-secondary truncate mt-0.5">
                      {hostname && item.itemType === 'link'
                        ? `${hostname} — ${item.description}`
                        : item.description}
                    </p>
                  )}
                </td>

                <td className="py-3 px-2.5 font-mono text-[11px] uppercase tracking-[0.06em] text-ink-muted whitespace-nowrap">
                  {formatTypeLabel(item)}
                </td>

                <td
                  className={`py-3 px-2.5 text-xs whitespace-nowrap hidden sm:table-cell ${
                    categoryAccent
                      ? categoryAccent.cardCategoryText
                      : 'text-ink-secondary'
                  }`}
                >
                  {item.category}
                </td>

                <td className="py-3 px-2.5 text-xs text-ink-muted whitespace-nowrap font-mono tabular-nums hidden md:table-cell">
                  {item.pricing}
                </td>

                <td className="py-3 px-2.5 text-xs text-ink-muted max-w-[170px] hidden xl:table-cell">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    {item.tags.map((tag) => {
                      const active = selectedTag === tag;
                      return onTagClick ? (
                        <button
                          key={tag}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTagClick(tag);
                          }}
                          className={`hover:text-ink cursor-pointer shrink-0 ${
                            active ? 'text-ink font-medium underline underline-offset-4' : ''
                          }`}
                        >
                          #{tag}
                        </button>
                      ) : (
                        <span key={tag} className="shrink-0">
                          #{tag}
                        </span>
                      );
                    })}
                  </div>
                </td>

                <td
                  className="py-3 pl-2.5 text-right whitespace-nowrap"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="inline-flex items-center justify-end gap-2.5 text-xs">
                    {safeRepoHref && (
                      <a
                        href={safeRepoHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open GitHub repo for ${item.title}`}
                        title="Open GitHub repository"
                        className="text-ink-muted hover:text-ink transition-colors"
                      >
                        <Github className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    )}

                    {item.content && (
                      <button
                        type="button"
                        onClick={(e) => handleCopyContent(e, item)}
                        aria-label={`Copy content for ${item.title}`}
                        className="inline-flex items-center gap-1 font-medium text-ink hover:underline underline-offset-4 cursor-pointer"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3 h-3" aria-hidden="true" />
                        )}
                        <span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
                      </button>
                    )}

                    {canInspect && (
                      <button
                        type="button"
                        onClick={() => onInspect?.(item)}
                        aria-label={`Inspect ${item.title}`}
                        className="inline-flex items-center gap-0.5 text-ink-secondary hover:text-ink hover:underline underline-offset-4 cursor-pointer"
                      >
                        <span>View</span>
                        <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}

                    {isAdmin &&
                      (confirmDeleteId === item.id ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => handleConfirmDelete(e, item.id)}
                            disabled={deletingId === item.id}
                            className="text-xs font-medium text-danger hover:underline cursor-pointer"
                          >
                            {deletingId === item.id ? '…' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-xs text-ink-muted hover:text-ink cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onEdit?.(item)}
                            aria-label={`Edit ${item.title}`}
                            className="p-1 text-ink-muted hover:text-ink cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label={`Delete ${item.title}`}
                            className="p-1 text-ink-muted hover:text-danger cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </>
                      ))}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

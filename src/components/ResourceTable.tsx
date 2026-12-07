import { useEffect, useRef, useState, type MouseEvent } from 'react';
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
import { triggerHaptic } from '../utils/haptics.ts';
import { getFaviconUrl, getHostname, getSafeHref } from '../utils/url.ts';

function TableVisitIcon({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  const faviconUrl = getFaviconUrl(url);

  if (faviconUrl && !failed) {
    return (
      <img
        src={faviconUrl}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-4 h-4 object-contain rounded-[2px] dark:bg-slate-200/95 dark:p-[2px] dark:rounded-[4px] shrink-0"
      />
    );
  }
  return <ArrowUpRight className="w-3 h-3 shrink-0" aria-hidden="true" />;
}

interface ResourceTableProps {
  items: ResourceItem[];
  isAdmin?: boolean;
  selectedCategory: string;
  selectedTag?: string | null;
  onTagClick?: (tag: string) => void;
  onInspect?: (item: ResourceItem, triggerEl?: HTMLElement | null) => void;
  onTrackVisit?: (item: ResourceItem) => void;
  onEdit?: (item: ResourceItem) => void;
  onDelete?: (id: number) => Promise<void>;
}

/**
 * Borderless-sided editorial index ledger with crisp horizontal rules,
 * universal row overlay inspection via click/Enter/Space on entry buttons,
 * independent Visit/Repo/Copy/Tag/Admin controls, and mono index numbers.
 */
export function ResourceTable({
  items,
  isAdmin = false,
  selectedCategory,
  selectedTag = null,
  onTagClick,
  onInspect,
  onTrackVisit,
  onEdit,
  onDelete,
}: ResourceTableProps) {
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [copiedHexKey, setCopiedHexKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const copyIdTimerRef = useRef<number | null>(null);
  const copyHexTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyIdTimerRef.current !== null) {
        window.clearTimeout(copyIdTimerRef.current);
      }
      if (copyHexTimerRef.current !== null) {
        window.clearTimeout(copyHexTimerRef.current);
      }
    };
  }, []);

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
    triggerHaptic('success');
    setCopiedId(item.id);
    if (copyIdTimerRef.current !== null) {
      window.clearTimeout(copyIdTimerRef.current);
    }
    copyIdTimerRef.current = window.setTimeout(() => {
      setCopiedId((prev) => (prev === item.id ? null : prev));
    }, 1800);
  };

  const handleCopyHex = async (e: MouseEvent, itemId: number, hex: string) => {
    e.stopPropagation();
    await copyText(hex);
    triggerHaptic('success');
    const key = `${itemId}:${hex}`;
    setCopiedHexKey(key);
    if (copyHexTimerRef.current !== null) {
      window.clearTimeout(copyHexTimerRef.current);
    }
    copyHexTimerRef.current = window.setTimeout(() => {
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
    return 'Website';
  };

  return (
    <div className="border-b border-hairline overflow-x-auto">
      <table className="w-full text-left border-collapse table-auto">
        <thead>
          <tr className="border-b border-hairline text-xs font-medium text-ink-muted">
            <th className="py-2.5 pr-3 w-8">#</th>
            <th className="py-2.5 px-2.5">Entry</th>
            <th className="py-2.5 px-2.5 whitespace-nowrap">Type</th>
            <th className="py-2.5 px-2.5 whitespace-nowrap hidden sm:table-cell">Category</th>
            <th className="py-2.5 px-2.5 whitespace-nowrap hidden md:table-cell">Pricing</th>
            <th className="py-2.5 px-2.5 hidden lg:table-cell">Tags</th>
            <th className="py-2.5 pl-2.5 text-right whitespace-nowrap">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline text-sm">
          {items.map((item, idx) => {
            const safeHref = getSafeHref(item.url);
            const safeRepoHref = getSafeHref(item.repoUrl);
            const hostname = getHostname(safeHref ?? safeRepoHref);
            const isHighlighted =
              selectedCategory !== 'All' && selectedCategory === item.category;
            const itemAccent = getCategoryAccent(item.category);
            const rowIndex = String(idx + 1);

            return (
              <tr
                key={item.id}
                onClick={(e) => {
                  const target = e.target as HTMLElement;
                  if (target.closest('a, button')) return;
                  const trigger = e.currentTarget.querySelector<HTMLElement>(
                    '[data-row-trigger="true"]'
                  );
                  onInspect?.(item, trigger ?? e.currentTarget);
                }}
                className="transition-colors hover:bg-raised/45 cursor-pointer"
              >
                <td className="py-3 pr-3 text-xs tabular-nums text-ink-muted align-top">
                  {rowIndex}
                </td>

                <td className="py-3 px-2.5 max-w-[380px]">
                  <div className="flex items-center gap-2 min-w-0">
                    {!item.isPublic && (
                      <Lock
                        className="w-3.5 h-3.5 text-ink shrink-0"
                        aria-label="Private"
                      />
                    )}
                    <button
                      type="button"
                      data-row-trigger="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspect?.(item, e.currentTarget);
                      }}
                      aria-label={`Open details for ${item.title}`}
                      className="text-left font-display font-semibold text-ink hover:underline underline-offset-4 decoration-ink-muted truncate cursor-pointer rounded-[6px]"
                    >
                      {item.title}
                    </button>
                  </div>

                  {item.meta?.kind === 'palette' ? (
                    <div
                      className="mt-1.5 flex items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {item.meta.colors.map((hex) => {
                        const key = `${item.id}:${hex}`;
                        return (
                          <button
                            key={hex}
                            type="button"
                            onClick={(e) => handleCopyHex(e, item.id, hex)}
                            data-copy-pulse={copiedHexKey === key ? 'true' : undefined}
                            title={copiedHexKey === key ? `Copied ${hex}` : `Copy ${hex}`}
                            aria-label={`Copy ${hex}`}
                            style={{ backgroundColor: hex }}
                            className="haptic-copy-pop w-4 h-4 rounded-full border border-ink/15 hover:scale-110 transition-transform cursor-pointer shrink-0"
                          />
                        );
                      })}
                      {copiedHexKey?.startsWith(`${item.id}:`) && (
                        <span
                          aria-live="polite"
                          className="text-[11px] font-mono text-ink-muted"
                        >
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

                <td className="py-3 px-2.5 text-xs text-ink-muted whitespace-nowrap">
                  {formatTypeLabel(item)}
                </td>

                <td className="py-3 px-2.5 text-xs whitespace-nowrap hidden sm:table-cell">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: itemAccent.color }}
                      className="w-2 h-2 rounded-full shrink-0"
                    />
                    <span
                      style={{ color: itemAccent.color }}
                      className={
                        isHighlighted
                          ? 'font-semibold underline decoration-2 underline-offset-4'
                          : 'font-medium'
                      }
                    >
                      {item.category}
                    </span>
                  </span>
                </td>

                <td className="py-3 px-2.5 text-xs text-ink-muted whitespace-nowrap hidden md:table-cell">
                  {item.pricing}
                </td>

                <td
                  className="py-3 px-2.5 text-xs text-ink-muted max-w-[180px] hidden lg:table-cell"
                  onClick={(e) => e.stopPropagation()}
                >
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
                          className={`hover:text-ink cursor-pointer shrink-0 rounded-[4px] ${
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
                  <div className="inline-flex items-center justify-end gap-1.5 text-xs">
                    {safeRepoHref && (
                      <a
                        href={safeRepoHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => onTrackVisit?.(item)}
                        aria-label={`Open GitHub repo for ${item.title}`}
                        title="Open GitHub repository"
                        className="motion-press pad-icon text-ink-muted hover:text-ink hover:bg-raised/75 rounded-[8px]"
                      >
                        <Github className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    )}

                    {safeHref && (item.itemType === 'link' || item.itemType === 'repo') && (
                      <a
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => onTrackVisit?.(item)}
                        aria-label={`Visit ${item.title} website`}
                        className="motion-press pad-btn-xs inline-flex items-center gap-1.5 font-medium text-ink hover:bg-raised/80 rounded-[8px] whitespace-nowrap"
                      >
                        <TableVisitIcon url={safeHref} />
                        <span>Visit</span>
                      </a>
                    )}

                    {item.content &&
                      (item.itemType === 'prompt' ||
                        item.meta?.kind === 'component') && (
                        <button
                          type="button"
                          onClick={(e) => handleCopyContent(e, item)}
                          data-copy-pulse={copiedId === item.id ? 'true' : undefined}
                          aria-label={`Copy content for ${item.title}`}
                          className="haptic-copy-pop motion-press pad-btn-xs inline-flex items-center gap-1 font-medium text-ink hover:bg-raised/80 rounded-[8px] cursor-pointer"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3 h-3" aria-hidden="true" />
                          )}
                          <span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      )}

                    {isAdmin &&
                      (confirmDeleteId === item.id ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => handleConfirmDelete(e, item.id)}
                            disabled={deletingId === item.id}
                            className="pad-btn-xs text-xs font-medium text-danger hover:underline rounded-[6px] cursor-pointer"
                          >
                            {deletingId === item.id ? '…' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="pad-btn-xs text-xs text-ink-muted hover:text-ink rounded-[6px] cursor-pointer"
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
                            className="pad-icon text-ink-muted hover:text-ink hover:bg-raised/75 rounded-[8px] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('warning');
                              setConfirmDeleteId(item.id);
                            }}
                            aria-label={`Delete ${item.title}`}
                            className="pad-icon text-ink-muted hover:text-danger hover:bg-danger/10 rounded-[8px] cursor-pointer"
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

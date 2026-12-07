import { Check, ChevronDown } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { triggerHaptic } from '../utils/haptics.ts';

export interface StyledSelectOption {
  value: string;
  label: string;
  metaText?: string;
  dotColor?: string;
}

interface StyledSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: StyledSelectOption[];
  ariaLabel?: string;
  leadingIcon?: ReactNode;
  showTriggerMeta?: boolean;
  triggerClassName?: string;
  menuClassName?: string;
  menuAlign?: 'left' | 'right';
}

/**
 * Design-matched custom popover select menu replacing native browser <select> chrome.
 * Supports keyboard navigation (ArrowUp/Down, Home/End, Enter, Escape), optional
 * category color dots, tabular count suffixes, and viewport-safe mobile widths.
 */
export function StyledSelect({
  id,
  value,
  onChange,
  options,
  ariaLabel,
  leadingIcon,
  showTriggerMeta = true,
  triggerClassName = '',
  menuClassName = '',
  menuAlign = 'left',
}: StyledSelectProps) {
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(() =>
    Math.max(
      0,
      options.findIndex((o) => o.value === value)
    )
  );

  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const selectedOption =
    options.find((opt) => opt.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const selectedIdx = Math.max(
      0,
      options.findIndex((o) => o.value === value)
    );
    setHighlightedIndex(selectedIdx);

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleGlobalKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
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
  }, [open, options, value]);

  useEffect(() => {
    if (open) {
      optionRefs.current[highlightedIndex]?.scrollIntoView({
        block: 'nearest',
      });
    }
  }, [open, highlightedIndex]);

  const commitSelection = (nextValue: string) => {
    triggerHaptic('tick');
    onChange(nextValue);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        event.preventDefault();
        triggerHaptic('detent');
        setOpen(true);
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      triggerHaptic('tick');
      setHighlightedIndex((prev) => (prev + 1) % options.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      triggerHaptic('tick');
      setHighlightedIndex((prev) => (prev - 1 + options.length) % options.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      triggerHaptic('tick');
      setHighlightedIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      triggerHaptic('tick');
      setHighlightedIndex(Math.max(0, options.length - 1));
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const chosen = options[highlightedIndex];
      if (chosen) commitSelection(chosen.value);
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  const alignClasses =
    menuAlign === 'right' ? 'right-0 left-auto' : 'left-0 right-auto';

  return (
    <div
      ref={rootRef}
      onKeyDown={handleKeyDown}
      className={`relative ${open ? 'z-40' : ''}`}
    >
      <button
        id={id}
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        onClick={() => {
          setOpen((prev) => {
            triggerHaptic(prev ? 'tick' : 'detent');
            return !prev;
          });
        }}
        className={`motion-press w-full inline-flex items-center justify-between gap-2 text-left cursor-pointer ${triggerClassName}`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          {leadingIcon}
          {selectedOption?.dotColor && (
            <span
              aria-hidden="true"
              style={{ backgroundColor: selectedOption.dotColor }}
              className="w-2 h-2 rounded-full shrink-0"
            />
          )}
          <span className="truncate">{selectedOption?.label}</span>
          {showTriggerMeta && selectedOption?.metaText && (
            <span className="text-[11px] tabular-nums opacity-70 shrink-0">
              {selectedOption.metaText}
            </span>
          )}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`w-3.5 h-3.5 text-ink-muted shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-ink' : ''
          }`}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className={`animate-dropdown-in glass-popover absolute ${alignClasses} min-w-[max(100%,232px)] max-w-[calc(100vw-2rem)] sm:min-w-[220px] mt-1.5 z-50 bg-card-solid/95 border border-hairline rounded-[14px] p-1.5 max-h-72 overflow-y-auto ${menuClassName}`}
        >
          {options.map((option, index) => {
            const isSelected = option.value === value;
            const isHighlighted = index === highlightedIndex;
            return (
              <button
                key={option.value}
                ref={(el) => {
                  optionRefs.current[index] = el;
                }}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightedIndex(index)}
                onClick={() => commitSelection(option.value)}
                className={`w-full flex items-center justify-between gap-3 px-2.5 py-2.5 sm:py-2 text-left text-xs rounded-[8px] transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-raised/85 text-ink font-semibold'
                    : isHighlighted
                      ? 'bg-raised/55 text-ink'
                      : 'text-ink-secondary hover:bg-raised/50 hover:text-ink'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  {option.dotColor && (
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: option.dotColor }}
                      className="w-2 h-2 rounded-full shrink-0"
                    />
                  )}
                  <span className="whitespace-nowrap truncate">{option.label}</span>
                </span>

                <span className="inline-flex items-center gap-1.5 shrink-0">
                  {option.metaText && (
                    <span className="text-[11px] font-normal tabular-nums text-ink-muted">
                      {option.metaText}
                    </span>
                  )}
                  {isSelected && (
                    <Check className="w-3.5 h-3.5 text-ink shrink-0" aria-hidden="true" />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

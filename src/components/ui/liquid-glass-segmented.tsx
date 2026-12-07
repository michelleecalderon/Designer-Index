'use client';

import type { LucideIcon } from 'lucide-react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { cn } from '../../lib/utils.ts';
import { triggerHaptic } from '../../utils/haptics.ts';

export interface LiquidGlassOption<T extends string> {
  value: T;
  label: string;
  title: string;
  ariaLabel?: string;
  Icon: LucideIcon;
}

interface LiquidGlassSegmentedProps<T extends string> {
  layoutId: string;
  ariaLabel: string;
  value: T;
  options: Array<LiquidGlassOption<T>>;
  onChange: (nextValue: T) => void;
  iconOnlyWhenInactive?: boolean;
  className?: string;
}

/**
 * Liquid-glass segmented switcher inspired by iOS 26 / 21st.dev liquid-glass-theme-toggle:
 * - Spring-gliding translucent pill moves seamlessly between segments on selection
 * - Pressing or dragging transforms the thumb into crystal-clear refractive glass that
 *   scrubs live across options and snaps cleanly on release
 * - Preserves icon-only inactive buttons and reveals the active label
 */
export function LiquidGlassSegmented<T extends string>({
  layoutId,
  ariaLabel,
  value,
  options,
  onChange,
  iconOnlyWhenInactive = true,
  className,
}: LiquidGlassSegmentedProps<T>) {
  const prefersReducedMotion = useReducedMotion();
  const [isPressing, setIsPressing] = useState(false);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pressStartXRef = useRef<number>(0);
  const didDragRef = useRef<boolean>(false);
  const pressPulseTimerRef = useRef<number | null>(null);
  const latestValueRef = useRef<T>(value);
  latestValueRef.current = value;

  useEffect(() => {
    return () => {
      if (pressPulseTimerRef.current !== null) {
        window.clearTimeout(pressPulseTimerRef.current);
      }
    };
  }, []);

  const clearPulseTimer = () => {
    if (pressPulseTimerRef.current !== null) {
      window.clearTimeout(pressPulseTimerRef.current);
      pressPulseTimerRef.current = null;
    }
  };

  const resolveOptionAtClientX = (clientX: number): T | null => {
    for (let i = 0; i < options.length; i++) {
      const btn = buttonRefs.current[i];
      if (!btn) continue;
      const rect = btn.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right) {
        return options[i].value;
      }
    }
    // Clamp to outer segments if dragged slightly past track edges
    const firstBtn = buttonRefs.current[0];
    const lastBtn = buttonRefs.current[options.length - 1];
    if (firstBtn && clientX < firstBtn.getBoundingClientRect().left) {
      return options[0]?.value ?? null;
    }
    if (lastBtn && clientX > lastBtn.getBoundingClientRect().right) {
      return options[options.length - 1]?.value ?? null;
    }
    return null;
  };

  const handleTrackPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    clearPulseTimer();
    setIsPressing(true);
    pressStartXRef.current = e.clientX;
    didDragRef.current = false;

    const handleWindowMove = (moveEvent: PointerEvent) => {
      if (Math.abs(moveEvent.clientX - pressStartXRef.current) > 5) {
        didDragRef.current = true;
      }
      if (!didDragRef.current) return;
      const hovered = resolveOptionAtClientX(moveEvent.clientX);
      if (hovered && hovered !== latestValueRef.current) {
        triggerHaptic('detent');
        onChange(hovered);
      }
    };

    const handleWindowEnd = () => {
      window.removeEventListener('pointermove', handleWindowMove);
      window.removeEventListener('pointerup', handleWindowEnd);
      window.removeEventListener('pointercancel', handleWindowEnd);

      // Brief refraction hold on quick click so the liquid glass state is palpable
      clearPulseTimer();
      pressPulseTimerRef.current = window.setTimeout(
        () => {
          setIsPressing(false);
          didDragRef.current = false;
        },
        didDragRef.current ? 40 : 120
      );
    };

    window.addEventListener('pointermove', handleWindowMove);
    window.addEventListener('pointerup', handleWindowEnd);
    window.addEventListener('pointercancel', handleWindowEnd);
  };

  const handleSegmentClick = (nextValue: T) => {
    if (didDragRef.current) return;
    clearPulseTimer();
    setIsPressing(true);
    triggerHaptic(nextValue !== latestValueRef.current ? 'detent' : 'tick');
    onChange(nextValue);
    pressPulseTimerRef.current = window.setTimeout(() => {
      setIsPressing(false);
    }, 150);
  };

  const springTransition = prefersReducedMotion
    ? { duration: 0.01 }
    : {
        type: 'spring' as const,
        stiffness: 460,
        damping: 32,
        mass: 0.78,
      };

  return (
    <LayoutGroup id={layoutId}>
      <div
        ref={trackRef}
        role="group"
        aria-label={ariaLabel}
        onPointerDown={handleTrackPointerDown}
        className={cn(
          'liquid-glass-track inline-flex items-center gap-0.5 h-9 p-[3px] rounded-[11px] shrink-0 select-none touch-pan-y',
          className
        )}
      >
        {options.map(({ value: optionValue, label, title, ariaLabel: optAriaLabel, Icon }, idx) => {
          const active = value === optionValue;
          const showLabel = !iconOnlyWhenInactive || active;

          return (
            <button
              key={optionValue}
              ref={(el) => {
                buttonRefs.current[idx] = el;
              }}
              type="button"
              onClick={() => handleSegmentClick(optionValue)}
              aria-pressed={active}
              aria-label={optAriaLabel ?? title}
              title={title}
              className={cn(
                'relative h-full inline-flex items-center justify-center gap-1.5 text-xs rounded-[8px] whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150',
                active
                  ? 'px-2.5 text-ink font-semibold'
                  : 'px-2 text-ink-muted hover:text-ink'
              )}
            >
              {active && (
                <motion.span
                  layoutId="liquid-glass-thumb"
                  data-pressing={isPressing ? 'true' : 'false'}
                  transition={springTransition}
                  animate={
                    prefersReducedMotion
                      ? undefined
                      : {
                          scale: isPressing ? 1.07 : 1,
                        }
                  }
                  aria-hidden="true"
                  className="liquid-glass-thumb absolute inset-0 rounded-[8px] pointer-events-none"
                >
                  <span className="liquid-glass-sheen absolute inset-0 rounded-[8px]" />
                </motion.span>
              )}

              <Icon
                className="relative z-10 w-3.5 h-3.5 shrink-0 transition-transform duration-150"
                aria-hidden="true"
              />
              {showLabel && (
                <span className="relative z-10">{label}</span>
              )}
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}

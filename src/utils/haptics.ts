export type HapticPattern =
  | 'tick'
  | 'detent'
  | 'step'
  | 'open'
  | 'success'
  | 'warning';

export const HAPTIC_PATTERNS: Record<HapticPattern, number | number[]> = {
  tick: 8,
  detent: 12,
  step: 10,
  open: [10, 22, 16],
  success: [10, 28, 14],
  warning: [18, 30, 18],
};

export const HAPTIC_COOLDOWNS_MS: Record<HapticPattern, number> = {
  tick: 38,
  detent: 32,
  step: 45,
  open: 80,
  success: 70,
  warning: 80,
};

export interface HapticEnvironment {
  vibrate?: (pattern: number | number[]) => boolean;
  prefersReducedMotion: () => boolean;
  hasUserActivation: () => boolean;
  now: () => number;
}

export interface HapticController {
  trigger: (pattern: HapticPattern) => boolean;
  reset: () => void;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function createHapticController(env: HapticEnvironment): HapticController {
  const lastFiredAt: Partial<Record<HapticPattern, number>> = {};

  return {
    trigger(pattern: HapticPattern): boolean {
      if (typeof env.vibrate !== 'function') return false;
      if (env.prefersReducedMotion()) return false;
      if (!env.hasUserActivation()) return false;

      const currentTime = env.now();
      const previousTime = lastFiredAt[pattern];
      const cooldown = HAPTIC_COOLDOWNS_MS[pattern];
      if (
        typeof previousTime === 'number' &&
        currentTime - previousTime < cooldown
      ) {
        return false;
      }

      lastFiredAt[pattern] = currentTime;
      const pulse = HAPTIC_PATTERNS[pattern];
      try {
        return Boolean(env.vibrate(Array.isArray(pulse) ? [...pulse] : pulse));
      } catch {
        return false;
      }
    },
    reset() {
      for (const key of Object.keys(lastFiredAt) as HapticPattern[]) {
        delete lastFiredAt[key];
      }
    },
  };
}

let gestureActivated = false;
let gestureListenerInstalled = false;

function ensureGestureTracker(): void {
  if (gestureListenerInstalled || typeof window === 'undefined') return;
  gestureListenerInstalled = true;

  const markActivated = () => {
    gestureActivated = true;
  };

  window.addEventListener('pointerdown', markActivated, {
    capture: true,
    passive: true,
  });
  window.addEventListener('touchstart', markActivated, {
    capture: true,
    passive: true,
  });
  window.addEventListener('keydown', markActivated, {
    capture: true,
    passive: true,
  });
}

function hasBrowserUserActivation(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = (
    navigator as Navigator & {
      userActivation?: { hasBeenActive?: boolean; isActive?: boolean };
    }
  ).userActivation;
  if (ua && (ua.hasBeenActive || ua.isActive)) {
    return true;
  }
  return gestureActivated;
}

const defaultController = createHapticController({
  vibrate: (pattern) => {
    if (
      typeof navigator === 'undefined' ||
      typeof navigator.vibrate !== 'function'
    ) {
      return false;
    }
    return navigator.vibrate(pattern);
  },
  prefersReducedMotion,
  hasUserActivation: hasBrowserUserActivation,
  now: () =>
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now(),
});

ensureGestureTracker();

/**
 * Fires subtle hardware tactile vibration synced with UI interaction cues.
 * Respects reduced-motion preferences, user activation gating, and per-pattern
 * rate-limiting so fast flicks produce clean roulette ticks without buzzing.
 */
export function triggerHaptic(pattern: HapticPattern): boolean {
  ensureGestureTracker();
  return defaultController.trigger(pattern);
}

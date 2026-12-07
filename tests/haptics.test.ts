import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createHapticController,
  HAPTIC_COOLDOWNS_MS,
  HAPTIC_PATTERNS,
} from '../src/utils/haptics.ts';

test('triggers exact vibration pattern when user activation is present', () => {
  const calls: Array<number | number[]> = [];
  let nowMs = 1_000;
  const controller = createHapticController({
    vibrate: (pattern) => {
      calls.push(pattern);
      return true;
    },
    prefersReducedMotion: () => false,
    hasUserActivation: () => true,
    now: () => nowMs,
  });

  assert.equal(controller.trigger('tick'), true);
  nowMs += 100;
  assert.equal(controller.trigger('open'), true);
  nowMs += 100;
  assert.equal(controller.trigger('success'), true);

  assert.deepEqual(calls, [
    HAPTIC_PATTERNS.tick,
    HAPTIC_PATTERNS.open,
    HAPTIC_PATTERNS.success,
  ]);
});

test('suppresses haptic vibration when prefers-reduced-motion is enabled', () => {
  const calls: Array<number | number[]> = [];
  const controller = createHapticController({
    vibrate: (pattern) => {
      calls.push(pattern);
      return true;
    },
    prefersReducedMotion: () => true,
    hasUserActivation: () => true,
    now: () => 500,
  });

  assert.equal(controller.trigger('detent'), false);
  assert.equal(controller.trigger('open'), false);
  assert.equal(calls.length, 0);
});

test('suppresses haptic vibration prior to browser user activation', () => {
  const calls: Array<number | number[]> = [];
  let activated = false;
  const controller = createHapticController({
    vibrate: (pattern) => {
      calls.push(pattern);
      return true;
    },
    prefersReducedMotion: () => false,
    hasUserActivation: () => activated,
    now: () => 100,
  });

  assert.equal(controller.trigger('tick'), false);
  assert.equal(calls.length, 0);

  activated = true;
  assert.equal(controller.trigger('tick'), true);
  assert.deepEqual(calls, [HAPTIC_PATTERNS.tick]);
});

test('rate-limits rapid roulette ticks within cooldown while permitting distinct patterns', () => {
  const calls: Array<number | number[]> = [];
  let nowMs = 1_000;
  const controller = createHapticController({
    vibrate: (pattern) => {
      calls.push(pattern);
      return true;
    },
    prefersReducedMotion: () => false,
    hasUserActivation: () => true,
    now: () => nowMs,
  });

  assert.equal(controller.trigger('tick'), true);
  nowMs += 12;
  assert.equal(controller.trigger('tick'), false);
  assert.equal(controller.trigger('detent'), true);

  nowMs += HAPTIC_COOLDOWNS_MS.tick;
  assert.equal(controller.trigger('tick'), true);
  assert.deepEqual(calls, [
    HAPTIC_PATTERNS.tick,
    HAPTIC_PATTERNS.detent,
    HAPTIC_PATTERNS.tick,
  ]);
});

test('handles missing or throwing navigator.vibrate gracefully', () => {
  const missing = createHapticController({
    prefersReducedMotion: () => false,
    hasUserActivation: () => true,
    now: () => 200,
  });
  assert.equal(missing.trigger('success'), false);

  const throwing = createHapticController({
    vibrate: () => {
      throw new Error('Blocked by browser');
    },
    prefersReducedMotion: () => false,
    hasUserActivation: () => true,
    now: () => 200,
  });
  assert.equal(throwing.trigger('warning'), false);
});

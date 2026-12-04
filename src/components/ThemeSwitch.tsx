import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemeMode } from '../context/ThemeContext.tsx';
import {
  LiquidGlassSegmented,
  type LiquidGlassOption,
} from './ui/liquid-glass-segmented.tsx';

/**
 * Compact 3-mode liquid-glass segmented theme switch (Auto / Light / Dark):
 * inactive modes display icon-only and reveal their text label when selected,
 * with spring-gliding thumb and press/drag refraction.
 */
export function ThemeSwitch() {
  const { themeMode, resolvedTheme, setThemeMode } = useTheme();

  const options: Array<LiquidGlassOption<ThemeMode>> = [
    {
      value: 'auto',
      label: 'Auto',
      title: `Auto (device setting: ${resolvedTheme === 'dark' ? 'Dark' : 'Light'})`,
      Icon: Monitor,
    },
    {
      value: 'light',
      label: 'Light',
      title: 'Light mode',
      Icon: Sun,
    },
    {
      value: 'dark',
      label: 'Dark',
      title: 'Dark mode',
      Icon: Moon,
    },
  ];

  return (
    <LiquidGlassSegmented
      layoutId="theme-switch-pill"
      ariaLabel="Color theme"
      value={themeMode}
      options={options}
      onChange={setThemeMode}
    />
  );
}

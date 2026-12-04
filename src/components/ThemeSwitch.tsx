import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemeMode } from '../context/ThemeContext.tsx';

const THEME_OPTIONS: Array<{
  mode: ThemeMode;
  label: string;
  Icon: typeof Monitor;
}> = [
  { mode: 'auto', label: 'Auto', Icon: Monitor },
  { mode: 'light', label: 'Light', Icon: Sun },
  { mode: 'dark', label: 'Dark', Icon: Moon },
];

/**
 * Compact 3-mode segmented theme switch (Auto / Light / Dark) designed for
 * the top-right masthead and login view with clear WCAG contrast in both modes.
 */
export function ThemeSwitch() {
  const { themeMode, resolvedTheme, setThemeMode } = useTheme();

  return (
    <div
      role="group"
      aria-label="Color theme"
      className="inline-flex items-center gap-0.5 h-9 p-[3px] bg-raised/65 border border-hairline-strong rounded-[10px] shrink-0"
    >
      {THEME_OPTIONS.map(({ mode, label, Icon }) => {
        const active = themeMode === mode;
        const title =
          mode === 'auto'
            ? `Auto (device setting: ${resolvedTheme === 'dark' ? 'Dark' : 'Light'})`
            : `${label} mode`;

        return (
          <button
            key={mode}
            type="button"
            onClick={() => setThemeMode(mode)}
            aria-pressed={active}
            aria-label={title}
            title={title}
            className={`motion-press h-full px-2.5 inline-flex items-center gap-1.5 text-xs rounded-[7px] whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-card text-ink font-semibold shadow-[0_1px_3px_rgba(31,27,22,0.08)] dark:shadow-[0_1px_4px_rgba(4,7,14,0.45)]'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

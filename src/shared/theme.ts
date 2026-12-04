export interface PricingTheme {
  text: string;
  filterActive: string;
  filterHover: string;
}

/**
 * Neutral muted styling for Free, Freemium, and Paid resources
 * so chromatic accents remain reserved exclusively for categories.
 */
const NEUTRAL_PRICING_THEME: PricingTheme = {
  text: 'text-ink-muted',
  filterActive: 'bg-raised text-ink border-hairline-strong font-medium',
  filterHover: 'hover:text-ink',
};

export const PRICING_THEME: Record<'Free' | 'Freemium' | 'Paid', PricingTheme> = {
  Free: NEUTRAL_PRICING_THEME,
  Freemium: NEUTRAL_PRICING_THEME,
  Paid: NEUTRAL_PRICING_THEME,
};

export function getPricingTheme(pricing: string): PricingTheme | null {
  if (pricing === 'Free' || pricing === 'Freemium' || pricing === 'Paid') {
    return PRICING_THEME[pricing];
  }
  return null;
}

export interface CategoryAccent {
  hex: string;
  color: string;
  sidebarActive: string;
  sidebarLabelActive: string;
  sidebarCount: string;
  cardSurface: string;
  cardCategoryText: string;
  mobileSelect: string;
}

const DEFAULT_CATEGORY_ACCENT: CategoryAccent = {
  hex: '#1F1B16',
  color: 'var(--cat-default)',
  sidebarActive: 'text-ink font-semibold',
  sidebarLabelActive:
    'underline decoration-2 underline-offset-4 decoration-[#1F1B16] dark:decoration-[#D7E0EE]',
  sidebarCount: 'text-ink',
  cardSurface: 'bg-card border-hairline hover:border-hairline-strong',
  cardCategoryText: 'text-ink font-semibold',
  mobileSelect: 'bg-raised border-ink-secondary text-ink font-semibold',
};

/**
 * 12 unique category colors with paired Light & Dark contrast calibration:
 * - Light mode preserves the warm editorial palette
 * - Dark mode resolves `var(--cat-*)` and `dark:*` borders to >= 5.7:1 contrast hues
 */
export const CATEGORY_ACCENTS: Record<string, CategoryAccent> = {
  Prompts: {
    hex: '#D9363E',
    color: 'var(--cat-prompts)',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive:
      'underline decoration-2 underline-offset-4 decoration-[#D9363E] dark:decoration-[#FF7B80]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#D9363E]/70 dark:border-[#FF7B80]/65 shadow-[0_2px_10px_-4px_rgba(217,54,62,0.16)] dark:shadow-[0_2px_12px_-4px_rgba(255,123,128,0.22)] hover:border-[#D9363E] dark:hover:border-[#FF7B80]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#D9363E] dark:decoration-[#FF7B80]',
    mobileSelect:
      'bg-raised border-[#D9363E]/75 dark:border-[#FF7B80]/75 shadow-[0_1px_8px_-3px_rgba(217,54,62,0.18)] text-ink font-semibold',
  },
  'Color Palettes': {
    hex: '#E8590C',
    color: 'var(--cat-palettes)',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive:
      'underline decoration-2 underline-offset-4 decoration-[#E8590C] dark:decoration-[#FF8D4D]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#E8590C]/70 dark:border-[#FF8D4D]/65 shadow-[0_2px_10px_-4px_rgba(232,89,12,0.16)] dark:shadow-[0_2px_12px_-4px_rgba(255,141,77,0.22)] hover:border-[#E8590C] dark:hover:border-[#FF8D4D]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#E8590C] dark:decoration-[#FF8D4D]',
    mobileSelect:
      'bg-raised border-[#E8590C]/75 dark:border-[#FF8D4D]/75 shadow-[0_1px_8px_-3px_rgba(232,89,12,0.18)] text-ink font-semibold',
  },
  'Courses & Articles': {
    hex: '#C99700',
    color: 'var(--cat-courses)',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive:
      'underline decoration-2 underline-offset-4 decoration-[#C99700] dark:decoration-[#E8B931]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#C99700]/70 dark:border-[#E8B931]/65 shadow-[0_2px_10px_-4px_rgba(201,151,0,0.16)] dark:shadow-[0_2px_12px_-4px_rgba(232,185,49,0.22)] hover:border-[#C99700] dark:hover:border-[#E8B931]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#C99700] dark:decoration-[#E8B931]',
    mobileSelect:
      'bg-raised border-[#C99700]/75 dark:border-[#E8B931]/75 shadow-[0_1px_8px_-3px_rgba(201,151,0,0.18)] text-ink font-semibold',
  },
  'AI Tools': {
    hex: '#7FA20C',
    color: 'var(--cat-ai)',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive:
      'underline decoration-2 underline-offset-4 decoration-[#7FA20C] dark:decoration-[#A6C934]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#7FA20C]/70 dark:border-[#A6C934]/65 shadow-[0_2px_10px_-4px_rgba(127,162,12,0.16)] dark:shadow-[0_2px_12px_-4px_rgba(166,201,52,0.22)] hover:border-[#7FA20C] dark:hover:border-[#A6C934]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#7FA20C] dark:decoration-[#A6C934]',
    mobileSelect:
      'bg-raised border-[#7FA20C]/75 dark:border-[#A6C934]/75 shadow-[0_1px_8px_-3px_rgba(127,162,12,0.18)] text-ink font-semibold',
  },
  Mockups: {
    hex: '#2F9E44',
    color: 'var(--cat-mockups)',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive:
      'underline decoration-2 underline-offset-4 decoration-[#2F9E44] dark:decoration-[#51CF66]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#2F9E44]/70 dark:border-[#51CF66]/65 shadow-[0_2px_10px_-4px_rgba(47,158,68,0.16)] dark:shadow-[0_2px_12px_-4px_rgba(81,207,102,0.22)] hover:border-[#2F9E44] dark:hover:border-[#51CF66]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#2F9E44] dark:decoration-[#51CF66]',
    mobileSelect:
      'bg-raised border-[#2F9E44]/75 dark:border-[#51CF66]/75 shadow-[0_1px_8px_-3px_rgba(47,158,68,0.18)] text-ink font-semibold',
  },
  'Design Tools': {
    hex: '#0E9384',
    color: 'var(--cat-design)',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive:
      'underline decoration-2 underline-offset-4 decoration-[#0E9384] dark:decoration-[#2CD4BF]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#0E9384]/70 dark:border-[#2CD4BF]/65 shadow-[0_2px_10px_-4px_rgba(14,147,132,0.16)] dark:shadow-[0_2px_12px_-4px_rgba(44,212,191,0.22)] hover:border-[#0E9384] dark:hover:border-[#2CD4BF]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#0E9384] dark:decoration-[#2CD4BF]',
    mobileSelect:
      'bg-raised border-[#0E9384]/75 dark:border-[#2CD4BF]/75 shadow-[0_1px_8px_-3px_rgba(14,147,132,0.18)] text-ink font-semibold',
  },
  'Stock Media': {
    hex: '#1C8FD6',
    color: 'var(--cat-stock)',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive:
      'underline decoration-2 underline-offset-4 decoration-[#1C8FD6] dark:decoration-[#4DB8F5]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#1C8FD6]/70 dark:border-[#4DB8F5]/65 shadow-[0_2px_10px_-4px_rgba(28,143,214,0.16)] dark:shadow-[0_2px_12px_-4px_rgba(77,184,245,0.22)] hover:border-[#1C8FD6] dark:hover:border-[#4DB8F5]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#1C8FD6] dark:decoration-[#4DB8F5]',
    mobileSelect:
      'bg-raised border-[#1C8FD6]/75 dark:border-[#4DB8F5]/75 shadow-[0_1px_8px_-3px_rgba(28,143,214,0.18)] text-ink font-semibold',
  },
  'UI Inspiration': {
    hex: '#4C5BD4',
    color: 'var(--cat-ui)',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive:
      'underline decoration-2 underline-offset-4 decoration-[#4C5BD4] dark:decoration-[#8B9BFF]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#4C5BD4]/70 dark:border-[#8B9BFF]/65 shadow-[0_2px_10px_-4px_rgba(76,91,212,0.16)] dark:shadow-[0_2px_12px_-4px_rgba(139,155,255,0.22)] hover:border-[#4C5BD4] dark:hover:border-[#8B9BFF]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#4C5BD4] dark:decoration-[#8B9BFF]',
    mobileSelect:
      'bg-raised border-[#4C5BD4]/75 dark:border-[#8B9BFF]/75 shadow-[0_1px_8px_-3px_rgba(76,91,212,0.18)] text-ink font-semibold',
  },
  Fonts: {
    hex: '#8B4FD8',
    color: 'var(--cat-fonts)',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive:
      'underline decoration-2 underline-offset-4 decoration-[#8B4FD8] dark:decoration-[#BA8CFF]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#8B4FD8]/70 dark:border-[#BA8CFF]/65 shadow-[0_2px_10px_-4px_rgba(139,79,216,0.16)] dark:shadow-[0_2px_12px_-4px_rgba(186,140,255,0.22)] hover:border-[#8B4FD8] dark:hover:border-[#BA8CFF]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#8B4FD8] dark:decoration-[#BA8CFF]',
    mobileSelect:
      'bg-raised border-[#8B4FD8]/75 dark:border-[#BA8CFF]/75 shadow-[0_1px_8px_-3px_rgba(139,79,216,0.18)] text-ink font-semibold',
  },
  'Job Resources': {
    hex: '#C23DB5',
    color: 'var(--cat-jobs)',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive:
      'underline decoration-2 underline-offset-4 decoration-[#C23DB5] dark:decoration-[#E87AE0]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#C23DB5]/70 dark:border-[#E87AE0]/65 shadow-[0_2px_10px_-4px_rgba(194,61,181,0.16)] dark:shadow-[0_2px_12px_-4px_rgba(232,122,224,0.22)] hover:border-[#C23DB5] dark:hover:border-[#E87AE0]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#C23DB5] dark:decoration-[#E87AE0]',
    mobileSelect:
      'bg-raised border-[#C23DB5]/75 dark:border-[#E87AE0]/75 shadow-[0_1px_8px_-3px_rgba(194,61,181,0.18)] text-ink font-semibold',
  },
  'Icons & Illustrations': {
    hex: '#E0457B',
    color: 'var(--cat-icons)',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive:
      'underline decoration-2 underline-offset-4 decoration-[#E0457B] dark:decoration-[#FF75A3]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#E0457B]/70 dark:border-[#FF75A3]/65 shadow-[0_2px_10px_-4px_rgba(224,69,123,0.16)] dark:shadow-[0_2px_12px_-4px_rgba(255,117,163,0.22)] hover:border-[#E0457B] dark:hover:border-[#FF75A3]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#E0457B] dark:decoration-[#FF75A3]',
    mobileSelect:
      'bg-raised border-[#E0457B]/75 dark:border-[#FF75A3]/75 shadow-[0_1px_8px_-3px_rgba(224,69,123,0.18)] text-ink font-semibold',
  },
  Other: {
    hex: '#8A6F52',
    color: 'var(--cat-other)',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive:
      'underline decoration-2 underline-offset-4 decoration-[#8A6F52] dark:decoration-[#C4A684]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#8A6F52]/70 dark:border-[#C4A684]/65 shadow-[0_2px_10px_-4px_rgba(138,111,82,0.16)] dark:shadow-[0_2px_12px_-4px_rgba(196,166,132,0.22)] hover:border-[#8A6F52] dark:hover:border-[#C4A684]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#8A6F52] dark:decoration-[#C4A684]',
    mobileSelect:
      'bg-raised border-[#8A6F52]/75 dark:border-[#C4A684]/75 shadow-[0_1px_8px_-3px_rgba(138,111,82,0.18)] text-ink font-semibold',
  },
};

export function getCategoryAccent(category: string): CategoryAccent {
  return CATEGORY_ACCENTS[category] ?? DEFAULT_CATEGORY_ACCENT;
}

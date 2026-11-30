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
  sidebarActive: string;
  sidebarLabelActive: string;
  sidebarCount: string;
  cardSurface: string;
  cardCategoryText: string;
  mobileSelect: string;
}

const DEFAULT_CATEGORY_ACCENT: CategoryAccent = {
  hex: '#1F1B16',
  sidebarActive: 'text-ink font-semibold',
  sidebarLabelActive: 'underline decoration-2 underline-offset-4 decoration-[#1F1B16]',
  sidebarCount: 'text-ink',
  cardSurface: 'bg-card border-hairline hover:border-hairline-strong',
  cardCategoryText: 'text-ink font-semibold',
  mobileSelect: 'bg-raised border-ink-secondary text-ink font-semibold',
};

/**
 * 12 unique category colors preserved from the theme source of truth:
 * - Warm paper (#FDFBF7) & raised (#EFE9DF) surfaces remain neutral
 * - Active rail items use a sliding hairline indicator paired with a matching 2px underline
 * - Selected cards use a crisp category-colored hairline border and subtle warm ambient tint
 */
export const CATEGORY_ACCENTS: Record<string, CategoryAccent> = {
  Prompts: {
    hex: '#D9363E',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive: 'underline decoration-2 underline-offset-4 decoration-[#D9363E]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#D9363E]/70 shadow-[0_2px_10px_-4px_rgba(217,54,62,0.16)] hover:border-[#D9363E]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#D9363E]',
    mobileSelect:
      'bg-raised border-[#D9363E]/75 shadow-[0_1px_8px_-3px_rgba(217,54,62,0.18)] text-ink font-semibold',
  },
  'Color Palettes': {
    hex: '#E8590C',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive: 'underline decoration-2 underline-offset-4 decoration-[#E8590C]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#E8590C]/70 shadow-[0_2px_10px_-4px_rgba(232,89,12,0.16)] hover:border-[#E8590C]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#E8590C]',
    mobileSelect:
      'bg-raised border-[#E8590C]/75 shadow-[0_1px_8px_-3px_rgba(232,89,12,0.18)] text-ink font-semibold',
  },
  'Courses & Articles': {
    hex: '#C99700',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive: 'underline decoration-2 underline-offset-4 decoration-[#C99700]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#C99700]/70 shadow-[0_2px_10px_-4px_rgba(201,151,0,0.16)] hover:border-[#C99700]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#C99700]',
    mobileSelect:
      'bg-raised border-[#C99700]/75 shadow-[0_1px_8px_-3px_rgba(201,151,0,0.18)] text-ink font-semibold',
  },
  'AI Tools': {
    hex: '#7FA20C',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive: 'underline decoration-2 underline-offset-4 decoration-[#7FA20C]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#7FA20C]/70 shadow-[0_2px_10px_-4px_rgba(127,162,12,0.16)] hover:border-[#7FA20C]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#7FA20C]',
    mobileSelect:
      'bg-raised border-[#7FA20C]/75 shadow-[0_1px_8px_-3px_rgba(127,162,12,0.18)] text-ink font-semibold',
  },
  Mockups: {
    hex: '#2F9E44',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive: 'underline decoration-2 underline-offset-4 decoration-[#2F9E44]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#2F9E44]/70 shadow-[0_2px_10px_-4px_rgba(47,158,68,0.16)] hover:border-[#2F9E44]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#2F9E44]',
    mobileSelect:
      'bg-raised border-[#2F9E44]/75 shadow-[0_1px_8px_-3px_rgba(47,158,68,0.18)] text-ink font-semibold',
  },
  'Design Tools': {
    hex: '#0E9384',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive: 'underline decoration-2 underline-offset-4 decoration-[#0E9384]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#0E9384]/70 shadow-[0_2px_10px_-4px_rgba(14,147,132,0.16)] hover:border-[#0E9384]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#0E9384]',
    mobileSelect:
      'bg-raised border-[#0E9384]/75 shadow-[0_1px_8px_-3px_rgba(14,147,132,0.18)] text-ink font-semibold',
  },
  'Stock Media': {
    hex: '#1C8FD6',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive: 'underline decoration-2 underline-offset-4 decoration-[#1C8FD6]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#1C8FD6]/70 shadow-[0_2px_10px_-4px_rgba(28,143,214,0.16)] hover:border-[#1C8FD6]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#1C8FD6]',
    mobileSelect:
      'bg-raised border-[#1C8FD6]/75 shadow-[0_1px_8px_-3px_rgba(28,143,214,0.18)] text-ink font-semibold',
  },
  'UI Inspiration': {
    hex: '#4C5BD4',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive: 'underline decoration-2 underline-offset-4 decoration-[#4C5BD4]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#4C5BD4]/70 shadow-[0_2px_10px_-4px_rgba(76,91,212,0.16)] hover:border-[#4C5BD4]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#4C5BD4]',
    mobileSelect:
      'bg-raised border-[#4C5BD4]/75 shadow-[0_1px_8px_-3px_rgba(76,91,212,0.18)] text-ink font-semibold',
  },
  Fonts: {
    hex: '#8B4FD8',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive: 'underline decoration-2 underline-offset-4 decoration-[#8B4FD8]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#8B4FD8]/70 shadow-[0_2px_10px_-4px_rgba(139,79,216,0.16)] hover:border-[#8B4FD8]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#8B4FD8]',
    mobileSelect:
      'bg-raised border-[#8B4FD8]/75 shadow-[0_1px_8px_-3px_rgba(139,79,216,0.18)] text-ink font-semibold',
  },
  'Job Resources': {
    hex: '#C23DB5',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive: 'underline decoration-2 underline-offset-4 decoration-[#C23DB5]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#C23DB5]/70 shadow-[0_2px_10px_-4px_rgba(194,61,181,0.16)] hover:border-[#C23DB5]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#C23DB5]',
    mobileSelect:
      'bg-raised border-[#C23DB5]/75 shadow-[0_1px_8px_-3px_rgba(194,61,181,0.18)] text-ink font-semibold',
  },
  'Icons & Illustrations': {
    hex: '#E0457B',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive: 'underline decoration-2 underline-offset-4 decoration-[#E0457B]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#E0457B]/70 shadow-[0_2px_10px_-4px_rgba(224,69,123,0.16)] hover:border-[#E0457B]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#E0457B]',
    mobileSelect:
      'bg-raised border-[#E0457B]/75 shadow-[0_1px_8px_-3px_rgba(224,69,123,0.18)] text-ink font-semibold',
  },
  Other: {
    hex: '#8A6F52',
    sidebarActive: 'text-ink font-semibold',
    sidebarLabelActive: 'underline decoration-2 underline-offset-4 decoration-[#8A6F52]',
    sidebarCount: 'text-ink',
    cardSurface:
      'bg-card border-[#8A6F52]/70 shadow-[0_2px_10px_-4px_rgba(138,111,82,0.16)] hover:border-[#8A6F52]',
    cardCategoryText:
      'text-ink font-semibold underline decoration-2 underline-offset-4 decoration-[#8A6F52]',
    mobileSelect:
      'bg-raised border-[#8A6F52]/75 shadow-[0_1px_8px_-3px_rgba(138,111,82,0.18)] text-ink font-semibold',
  },
};

export function getCategoryAccent(category: string): CategoryAccent {
  return CATEGORY_ACCENTS[category] ?? DEFAULT_CATEGORY_ACCENT;
}

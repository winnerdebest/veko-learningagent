export type ThemeMode = 'paper' | 'dark';

export interface ThemeColors {
  mode: ThemeMode;
  bg: string;
  surface: string;
  surfaceSubtle: string;
  ink: string;
  inkSecondary: string;
  inkTertiary: string;
  border: string;
  borderStrong: string;
  accent: string;
  accentSoft: string;
  accentInk: string;
  success: string;
  successSoft: string;
  warning: string;
  danger: string;
  blurTint: 'light' | 'dark';
  statusBar: 'dark' | 'light';
}

// Native Apple iOS Daylight (#F2F2F7 canvas + #FFFFFF cards + Emerald-Mint)
export const PAPER_THEME: ThemeColors = {
  mode: 'paper',
  bg: '#F2F2F7',
  surface: '#FFFFFF',
  surfaceSubtle: '#E5E5EA',
  ink: '#000000',
  inkSecondary: '#58585C',
  inkTertiary: '#76767B',
  border: 'rgba(60, 60, 67, 0.12)',
  borderStrong: 'rgba(60, 60, 67, 0.22)',
  accent: '#0FA974',
  accentSoft: 'rgba(15, 169, 116, 0.12)',
  accentInk: '#FFFFFF',
  success: '#34C759',
  successSoft: 'rgba(52, 199, 89, 0.14)',
  warning: '#FF9500',
  danger: '#C81E1E',
  blurTint: 'light',
  statusBar: 'dark',
};

// Native Apple iOS Midnight (True OLED #000000 + #1C1C1E surfaces + Luminous Mint)
export const DARK_THEME: ThemeColors = {
  mode: 'dark',
  bg: '#000000',
  surface: '#1C1C1E',
  surfaceSubtle: '#2C2C2E',
  ink: '#FFFFFF',
  inkSecondary: '#98989F',
  inkTertiary: '#636366',
  border: 'rgba(255, 255, 255, 0.10)',
  borderStrong: 'rgba(255, 255, 255, 0.18)',
  accent: '#18C78B',
  accentSoft: 'rgba(24, 199, 139, 0.16)',
  accentInk: '#000000',
  success: '#30D158',
  successSoft: 'rgba(48, 209, 88, 0.16)',
  warning: '#FF9F0A',
  danger: '#FF453A',
  blurTint: 'dark',
  statusBar: 'light',
};

export const RADII = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

export const SPACING = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 22,
  xl: 30,
} as const;

export const SPRING_CONFIG = {
  damping: 20,
  stiffness: 280,
  mass: 0.85,
} as const;

export type PersonaVibeKey = 'chill' | 'savage' | 'brainrot';

export interface PersonaPalette {
  /** Primary badge / button fill color */
  solid: string;
  /** Darker bottom edge (4px tactile lip) for primary buttons */
  edge: string;
  /** High-contrast foreground text/icon on top of `solid` (>= 4.5:1) */
  onSolid: string;
  /** High-contrast accent text on `surface` and `bg` (>= 4.5:1) */
  text: string;
  /** Subtle translucent surface tint (~10%) for active cards & pills */
  softBg: string;
  /** Border color for active cards */
  border: string;
}

/**
 * Brand accent palette used across onboarding BEFORE the student chooses a tutor persona.
 * Uses Veko's signature emerald-mint tuned for WCAG 2.1 AA contrast (>= 4.5:1) in both modes.
 */
export const ONBOARDING_BRAND_ACCENT: Record<ThemeMode, PersonaPalette> = {
  paper: {
    solid: '#057A55',
    edge: '#03543A',
    onSolid: '#FFFFFF',
    text: '#057A55',
    softBg: 'rgba(5, 122, 85, 0.10)',
    border: '#057A55',
  },
  dark: {
    solid: '#18C78B',
    edge: '#0E8F63',
    onSolid: '#061A12',
    text: '#34D399',
    softBg: 'rgba(24, 199, 139, 0.11)',
    border: '#18C78B',
  },
};

export function getBrandAccent(mode: ThemeMode): PersonaPalette {
  return ONBOARDING_BRAND_ACCENT[mode];
}

/**
 * Persona palettes derived strictly from Veko's existing theme tokens
 * (Chill = Emerald accent, Savage = Danger red, Brainrot = Warning amber),
 * tuned for WCAG 2.1 AA contrast (>= 4.5:1) across Daylight and Midnight.
 */
export const PERSONA_THEMES: Record<ThemeMode, Record<PersonaVibeKey, PersonaPalette>> = {
  paper: {
    chill: {
      solid: '#065F46',
      edge: '#033F2E',
      onSolid: '#FFFFFF',
      text: '#065F46',
      softBg: 'rgba(15, 169, 116, 0.10)',
      border: '#065F46',
    },
    savage: {
      solid: '#C81E1E',
      edge: '#8E1414',
      onSolid: '#FFFFFF',
      text: '#B91C1C',
      softBg: 'rgba(239, 68, 68, 0.10)',
      border: '#C81E1E',
    },
    brainrot: {
      solid: '#F59E0B',
      edge: '#B45309',
      onSolid: '#1E1404',
      text: '#92400E',
      softBg: 'rgba(245, 158, 11, 0.11)',
      border: '#B45309',
    },
  },
  dark: {
    chill: {
      solid: '#18C78B',
      edge: '#0E8F63',
      onSolid: '#061A12',
      text: '#34D399',
      softBg: 'rgba(24, 199, 139, 0.11)',
      border: '#18C78B',
    },
    savage: {
      solid: '#F87171',
      edge: '#B91C1C',
      onSolid: '#1F0A0A',
      text: '#FCA5A5',
      softBg: 'rgba(239, 68, 68, 0.12)',
      border: '#F87171',
    },
    brainrot: {
      solid: '#F59E0B',
      edge: '#B45309',
      onSolid: '#1E1404',
      text: '#FCD34D',
      softBg: 'rgba(245, 158, 11, 0.12)',
      border: '#F59E0B',
    },
  },
};

export function getPersonaPalette(mode: ThemeMode, vibe: PersonaVibeKey): PersonaPalette {
  return PERSONA_THEMES[mode][vibe];
}


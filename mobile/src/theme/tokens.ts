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
  inkSecondary: '#6C6C70',
  inkTertiary: '#8E8E93',
  border: 'rgba(60, 60, 67, 0.12)',
  borderStrong: 'rgba(60, 60, 67, 0.22)',
  accent: '#0FA974',
  accentSoft: 'rgba(15, 169, 116, 0.12)',
  accentInk: '#FFFFFF',
  success: '#34C759',
  successSoft: 'rgba(52, 199, 89, 0.14)',
  warning: '#FF9500',
  danger: '#FF3B30',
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

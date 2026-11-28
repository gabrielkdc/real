export type GameFacadeThemeName = 'pastelLight' | 'neonDark';

export type PadKey = 'coral' | 'mint' | 'lavender' | 'amber';

export interface PadColorToken {
  readonly base: string;
  readonly active: string;
  readonly glow: string;
}

export interface GameTheme {
  readonly background: string;
  readonly surface: string;
  readonly surfaceMuted: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly border: string;
  readonly stealthDotActive: string;
  readonly stealthDotPaused: string;
  readonly pads: Readonly<Record<PadKey, PadColorToken>>;
}

export interface VaultTheme {
  readonly background: string;
  readonly surface: string;
  readonly surfaceElevated: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly border: string;
  readonly accent: string;
  readonly success: string;
  readonly warning: string;
  readonly danger: string;
}

export const PAD_KEYS: readonly PadKey[] = [
  'coral',
  'mint',
  'lavender',
  'amber',
] as const;

export const themes = {
  pastelLight: {
    background: '#F7F5F0',
    surface: '#FFFFFF',
    surfaceMuted: '#EFECE6',
    textPrimary: '#22252A',
    textSecondary: '#6B7280',
    border: '#E5E2DC',
    stealthDotActive: '#34C759',
    stealthDotPaused: '#CBD5E1',
    pads: {
      coral: {
        base: '#F4978E',
        active: '#EE6C5F',
        glow: 'rgba(238, 108, 95, 0.35)',
      },
      mint: {
        base: '#84DCC6',
        active: '#48C9A9',
        glow: 'rgba(72, 201, 169, 0.35)',
      },
      lavender: {
        base: '#B8B8FF',
        active: '#8E8EFF',
        glow: 'rgba(142, 142, 255, 0.35)',
      },
      amber: {
        base: '#FFD68A',
        active: '#F7B731',
        glow: 'rgba(247, 183, 49, 0.35)',
      },
    },
  } satisfies GameTheme,
  neonDark: {
    background: '#0A0E1A',
    surface: '#121829',
    surfaceMuted: '#1A2238',
    textPrimary: '#F8FAFC',
    textSecondary: '#94A3B8',
    border: '#24304D',
    stealthDotActive: '#22D3EE',
    stealthDotPaused: '#475569',
    pads: {
      coral: {
        base: '#FF2E93',
        active: '#FF66B2',
        glow: 'rgba(255, 46, 147, 0.55)',
      },
      mint: {
        base: '#00F5D4',
        active: '#66FFE8',
        glow: 'rgba(0, 245, 212, 0.55)',
      },
      lavender: {
        base: '#7B61FF',
        active: '#A794FF',
        glow: 'rgba(123, 97, 255, 0.55)',
      },
      amber: {
        base: '#FFB703',
        active: '#FFD166',
        glow: 'rgba(255, 183, 3, 0.55)',
      },
    },
  } satisfies GameTheme,
  vaultDark: {
    background: '#0B0F14',
    surface: '#131922',
    surfaceElevated: '#1B2330',
    textPrimary: '#F1F5F9',
    textSecondary: '#8B98A9',
    border: '#243040',
    accent: '#3B82F6',
    success: '#22C55E',
    warning: '#F59E0B',
    danger: '#EF4444',
  } satisfies VaultTheme,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const radius = {
  sm: 10,
  md: 16,
  lg: 24,
  pill: 999,
} as const;

export const typography = {
  title: { fontSize: 24, fontWeight: '700' as const },
  heading: { fontSize: 17, fontWeight: '600' as const },
  body: { fontSize: 14, fontWeight: '400' as const },
  caption: { fontSize: 12, fontWeight: '500' as const },
} as const;

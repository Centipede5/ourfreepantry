export const colors = {
  primary: '#176B4D',
  primaryLight: '#E5F5ED',
  primarySoft: '#D4F0E1',
  primaryDark: '#0B3D2D',
  accent: '#F59E0B',
  accentLight: '#FFF3CF',
  coral: '#E85D4F',
  sky: '#2F80ED',
  plum: '#7C3AED',
  background: '#F4F7F2',
  backgroundWarm: '#FFF9EC',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF3EE',
  surfaceTint: '#FAFCF7',
  border: '#DCE5DD',
  borderStrong: '#C5D4C8',
  text: '#18231F',
  textSecondary: '#53645C',
  textMuted: '#849089',
  error: '#DC2626',
  success: '#16A34A',
  warning: '#D97706',
  toolCall: '#EEE7FF',
  toolCallBorder: '#6D28D9',
  overlay: 'rgba(13, 27, 22, 0.56)',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const radii = {
  sm: 7,
  md: 12,
  lg: 18,
  xl: 26,
  full: 9999,
};

export const fontSize = {
  xs: 11,
  sm: 13,
  md: 15,
  lg: 17,
  xl: 20,
  xxl: 24,
  xxxl: 30,
};

export const fontWeight = {
  regular: '400' as const,
  medium: '500' as const,
  semibold: '600' as const,
  bold: '700' as const,
};

export const shadows = {
  sm: {
    shadowColor: '#163528',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  md: {
    shadowColor: '#163528',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 18,
    elevation: 5,
  },
  lg: {
    shadowColor: '#0B241A',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.16,
    shadowRadius: 28,
    elevation: 9,
  },
};

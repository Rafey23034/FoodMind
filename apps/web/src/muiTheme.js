import React, { useEffect } from 'react';
import { createTheme } from '@mui/material/styles';
import { Box, Chip, Paper, Snackbar, Alert, Stack, Typography } from '@mui/material';
import LocalFireDepartmentIcon from '@mui/icons-material/LocalFireDepartment';
import { Image } from 'react-native';
import { COLORS } from '@foodmind/ui/theme/colors';

export const FM_COLORS = {
  primary: '#FA542B',
  primaryDark: '#E44722',
  primaryLight: '#FFF0E9',
  primaryBorder: '#FFDACA',
  primaryMuted: '#FF9C79',
  background: '#FFFAF6',
  surface: '#FFFFFF',
  inputBackground: '#FAF8F6',
  text: '#211B18',
  textSecondary: '#807873',
  border: '#ECE7E2',
  success: '#239B66',
  successLight: '#E7F6EE',
  successBorder: '#CEEADD',
  danger: '#D64747',
  dangerLight: '#FDEDEE',
  warning: '#F2A53B',
  warningLight: '#FEF3C7',
  info: '#3B7DD8',
};

export const foodmindTheme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: FM_COLORS.primary,
      dark: FM_COLORS.primaryDark,
      light: FM_COLORS.primaryLight,
      contrastText: '#FFFFFF',
    },
    secondary: {
      main: FM_COLORS.primaryDark,
      light: FM_COLORS.primaryLight,
      contrastText: '#FFFFFF',
    },
    background: {
      default: FM_COLORS.background,
      paper: FM_COLORS.surface,
    },
    text: {
      primary: FM_COLORS.text,
      secondary: FM_COLORS.textSecondary,
    },
    divider: FM_COLORS.border,
    success: {
      main: FM_COLORS.success,
      light: FM_COLORS.successLight,
      contrastText: '#FFFFFF',
    },
    warning: {
      main: FM_COLORS.warning,
      light: FM_COLORS.warningLight,
      contrastText: FM_COLORS.text,
    },
    error: {
      main: FM_COLORS.danger,
      light: FM_COLORS.dangerLight,
      contrastText: '#FFFFFF',
    },
    info: {
      main: FM_COLORS.info,
    },
  },
  shape: {
    borderRadius: 10,
  },
  typography: {
    fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    h1: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 800, letterSpacing: '-0.025em', color: FM_COLORS.text },
    h2: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 700, letterSpacing: '-0.015em', color: FM_COLORS.text },
    h3: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 700, color: FM_COLORS.text },
    h4: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 700, color: FM_COLORS.text },
    h5: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 700, color: FM_COLORS.text },
    h6: { fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif', fontWeight: 700, color: FM_COLORS.text },
    button: { textTransform: 'none', fontWeight: 600 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          backgroundColor: FM_COLORS.background,
          color: FM_COLORS.text,
        },
      },
    },
    MuiStack: {
      defaultProps: { useFlexGap: true },
    },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: {
          borderRadius: 16,
          border: `1px solid ${FM_COLORS.border}`,
          boxShadow: '0 1px 3px rgba(33, 27, 24, 0.04)',
        },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: 10,
          fontWeight: 600,
          paddingInline: 16,
          paddingBlock: 8,
          '&:focus-visible': {
            outline: `2px solid ${FM_COLORS.info}`,
            outlineOffset: 2,
          },
        },
        containedPrimary: {
          backgroundColor: COLORS.primaryAction,
          color: COLORS.white,
          '&:hover': { backgroundColor: COLORS.primaryDark },
        },
        outlined: {
          borderColor: FM_COLORS.border,
          color: FM_COLORS.text,
          backgroundColor: FM_COLORS.surface,
          '&:hover': { borderColor: FM_COLORS.primaryBorder, backgroundColor: FM_COLORS.inputBackground },
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 10,
          backgroundColor: FM_COLORS.surface,
          '&:not(.MuiInputBase-multiline):has(> input)': { minHeight: 48 },
          '&.MuiInputBase-sizeSmall > input.MuiOutlinedInput-input': { paddingBlock: 14 },
          '&.MuiInputBase-multiline.MuiInputBase-sizeSmall': { paddingBlock: 14 },
          '& fieldset': { borderColor: '#DCD4CC' },
          '&:hover fieldset': { borderColor: FM_COLORS.primaryMuted },
          '&.Mui-focused fieldset': { borderColor: FM_COLORS.primary, borderWidth: 1.5 },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 600,
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: 16,
          padding: 4,
        },
      },
    },
  },
});

export function useFoodMindFonts() {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const id = 'foodmind-google-fonts';
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap';
    document.head.appendChild(link);
  }, []);
}

export function FoodMindBrandMark({ size = 40 }) {
  return (
    <Box
      aria-hidden="true"
      sx={{
        width: size,
        height: size,
        borderRadius: '12px',
        bgcolor: FM_COLORS.primary,
        color: '#FFFFFF',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        boxShadow: '0 2px 6px rgba(250, 84, 43, 0.25)',
      }}
    >
      <LocalFireDepartmentIcon sx={{ fontSize: Math.round(size * 0.56) }} />
    </Box>
  );
}

export function StatusPill({ label, tone = 'neutral', sx }) {
  const palette = {
    success: { bg: FM_COLORS.successLight, color: FM_COLORS.success, border: FM_COLORS.successBorder },
    warning: { bg: FM_COLORS.warningLight, color: '#9A6008', border: FM_COLORS.warning },
    danger: { bg: FM_COLORS.dangerLight, color: FM_COLORS.danger, border: '#F5C2C2' },
    primary: { bg: FM_COLORS.primaryLight, color: FM_COLORS.primaryDark, border: FM_COLORS.primaryBorder },
    neutral: { bg: FM_COLORS.inputBackground, color: FM_COLORS.textSecondary, border: FM_COLORS.border },
  }[tone] || { bg: FM_COLORS.inputBackground, color: FM_COLORS.textSecondary, border: FM_COLORS.border };

  return (
    <Chip
      size="small"
      label={label}
      sx={{
        bgcolor: palette.bg,
        color: palette.color,
        border: `1px solid ${palette.border}`,
        fontWeight: 600,
        fontSize: '0.75rem',
        height: 26,
        borderRadius: '999px',
        ...sx,
      }}
    />
  );
}

export function FoodPhotoBox({ source, symbol, alt, height = 176, sx }) {
  return (
    <Box
      sx={{
        position: 'relative',
        width: '100%',
        height,
        bgcolor: FM_COLORS.inputBackground,
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        ...sx,
      }}
    >
      {source ? (
        <Image
          source={source}
          resizeMode="cover"
          accessibilityLabel={alt || 'FoodMind dish'}
          style={{ width: '100%', height: '100%' }}
        />
      ) : (
        <Typography sx={{ fontSize: 40 }} aria-hidden="true">
          {symbol || '🍽️'}
        </Typography>
      )}
    </Box>
  );
}

export function StitchToast({ open, message, onClose, severity = 'success' }) {
  return (
    <Snackbar
      open={Boolean(open && message)}
      autoHideDuration={2800}
      onClose={onClose}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
    >
      <Alert
        onClose={onClose}
        severity={severity}
        variant="filled"
        sx={{
          bgcolor: severity === 'success' ? FM_COLORS.text : undefined,
          color: '#FFFFFF',
          borderRadius: '12px',
          fontWeight: 600,
          boxShadow: '0 8px 24px rgba(33, 27, 24, 0.18)',
          '& .MuiAlert-icon': { color: severity === 'success' ? '#7FD9A2' : '#FFFFFF' },
        }}
      >
        {message}
      </Alert>
    </Snackbar>
  );
}

export function PageTitleHeader({ kicker, title, subtitle, badge, actions, sx }) {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 3, ...sx, justifyContent: "space-between", alignItems: { xs: 'flex-start', sm: 'flex-end' } }}
    >
      <Box>
        {kicker ? (
          <Typography
            variant="caption"
            sx={{ color: FM_COLORS.primaryDark, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', display: 'block', mb: 0.5 }}
          >
            {kicker}
          </Typography>
        ) : null}
        <Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", gap: 1.5 }}>
          <Typography variant="h4" component="h1" sx={{ fontSize: { xs: '1.6rem', md: '1.9rem' }, fontWeight: 800 }}>
            {title}
          </Typography>
          {badge}
        </Stack>
        {subtitle ? (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {subtitle}
          </Typography>
        ) : null}
      </Box>
      {actions ? (
        <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.25, alignItems: "center", flexShrink: 0 }}>
          {actions}
        </Stack>
      ) : null}
    </Stack>
  );
}

export function CardPanel({ children, sx, ...rest }) {
  return (
    <Paper sx={{ p: 3, bgcolor: FM_COLORS.surface, ...sx }} {...rest}>
      {children}
    </Paper>
  );
}

import { createTheme } from '@mui/material/styles';
import { TOKENS } from './tokens';

const FONT = '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

/**
 * Tema do MUI a partir das cores de src/theme/tokens.js.
 * @param {'light'|'dark'} mode
 */
export function createAppTheme(mode = 'light') {
  const t = TOKENS[mode] || TOKENS.light;
  const dark = mode === 'dark';
  const softShadow = dark ? 'none' : '0 1px 2px rgba(16, 36, 43, 0.06), 0 8px 24px rgba(16, 36, 43, 0.06)';

  return createTheme({
    palette: {
      mode: dark ? 'dark' : 'light',
      primary: { main: t.primary, dark: t.primaryDark, light: t.primaryLight, contrastText: t.onPrimary },
      secondary: { main: t.primary, dark: t.primaryDark, light: t.primaryLight, contrastText: t.onPrimary },
      success: { main: t.income, contrastText: dark ? '#04201F' : '#FFFFFF' },
      error: { main: t.expense, contrastText: dark ? '#2A0A0A' : '#FFFFFF' },
      warning: { main: t.warning, contrastText: dark ? '#2A1A00' : '#FFFFFF' },
      info: { main: t.info, contrastText: dark ? '#04202E' : '#FFFFFF' },
      background: { default: t.background, paper: t.surface },
      text: { primary: t.text, secondary: t.muted },
      divider: t.border,
      // Cores próprias do app, usadas pelos componentes (theme.palette.app.hero etc.).
      app: t
    },
    shape: { borderRadius: 12 },
    typography: {
      fontFamily: FONT,
      h1: { fontWeight: 700 },
      h2: { fontWeight: 700 },
      h3: { fontWeight: 700 },
      h4: { fontWeight: 700, letterSpacing: '-0.01em' },
      h5: { fontWeight: 700, letterSpacing: '-0.01em' },
      h6: { fontWeight: 700 },
      subtitle1: { fontWeight: 600 },
      button: { textTransform: 'none', fontWeight: 600, letterSpacing: 0 }
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: { backgroundColor: t.background }
        }
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { borderRadius: 999, paddingInline: 18, minHeight: 40 },
          sizeLarge: { minHeight: 48, paddingInline: 22 },
          outlined: { borderColor: t.border, '&:hover': { borderColor: t.inputBorder } },
          outlinedInherit: { borderColor: t.border }
        }
      },
      MuiPaper: {
        styleOverrides: {
          root: { backgroundImage: 'none' },
          rounded: { borderRadius: 20 },
          elevation1: { boxShadow: softShadow, border: `1px solid ${t.border}` },
          elevation2: { boxShadow: softShadow, border: `1px solid ${t.border}` },
          elevation3: { boxShadow: softShadow, border: `1px solid ${t.border}` }
        }
      },
      MuiDialog: {
        styleOverrides: {
          paper: { border: `1px solid ${t.border}` },
          paperFullScreen: { borderRadius: 0, border: 'none' }
        }
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: { borderRadius: 12, backgroundColor: dark ? t.surfaceAlt : t.surface },
          notchedOutline: { borderColor: t.inputBorder }
        }
      },
      MuiChip: { styleOverrides: { root: { fontWeight: 600 } } },
      MuiMenu: { styleOverrides: { paper: { border: `1px solid ${t.border}` } } },
      MuiBottomNavigation: { styleOverrides: { root: { backgroundColor: t.surface } } },
      MuiBottomNavigationAction: {
        styleOverrides: {
          root: { color: t.muted, minWidth: 0, flex: '1 1 0', overflow: 'hidden', '&.Mui-selected': { color: t.accentInk } },
          // Cinco itens cabem num celular de 320 px ("Categorias" tem 56 px na Inter): o item
          // ativo fica em negrito, sem aumentar, e um rótulo nunca alarga a barra.
          label: {
            fontSize: '0.6875rem',
            maxWidth: '100%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            '&.Mui-selected': { fontSize: '0.6875rem', fontWeight: 700 }
          }
        }
      },
      MuiFab: { styleOverrides: { root: { boxShadow: dark ? 'none' : '0 6px 16px rgba(14, 74, 90, 0.35)' } } },
      MuiLink: { styleOverrides: { root: { color: t.accentInk, fontWeight: 600 } } },
      MuiAlert: { styleOverrides: { root: { borderRadius: 12 } } }
    }
  });
}

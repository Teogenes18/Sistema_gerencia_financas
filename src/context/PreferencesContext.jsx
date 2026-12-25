import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { createAppTheme } from '../theme/createAppTheme';
import { formatMoney, readPreferences, savePreferences } from '../theme/preferences';

const storage = typeof window !== 'undefined' ? window.localStorage : null;
const PreferencesContext = createContext(null);

/**
 * Modo claro/escuro e "esconder valores", com o tema do MUI correspondente.
 * As escolhas ficam guardadas neste aparelho (src/theme/preferences.js).
 */
export function PreferencesProvider({ children }) {
  const [prefs, setPrefs] = useState(() => readPreferences(storage));

  useEffect(() => {
    savePreferences(storage, prefs);
    // Barras do navegador e do sistema, e controles nativos (datas, rolagem), no modo certo.
    document.documentElement.style.colorScheme = prefs.mode;
  }, [prefs]);

  const theme = useMemo(() => createAppTheme(prefs.mode), [prefs.mode]);
  const toggleMode = useCallback(() => setPrefs((p) => ({ ...p, mode: p.mode === 'dark' ? 'light' : 'dark' })), []);
  const toggleHideValues = useCallback(() => setPrefs((p) => ({ ...p, hideValues: !p.hideValues })), []);
  const money = useCallback((value, options) => formatMoney(value, { ...options, hidden: prefs.hideValues }), [prefs.hideValues]);

  const value = useMemo(
    () => ({ mode: prefs.mode, hideValues: prefs.hideValues, toggleMode, toggleHideValues, money }),
    [prefs, toggleMode, toggleHideValues, money]
  );

  return (
    <PreferencesContext.Provider value={value}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {children}
      </ThemeProvider>
    </PreferencesContext.Provider>
  );
}

/** @returns {{ mode: 'light'|'dark', hideValues: boolean, toggleMode(): void, toggleHideValues(): void, money(value: number, options?: object): string }} */
export function usePreferences() {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error('usePreferences precisa estar dentro de <PreferencesProvider>.');
  return context;
}

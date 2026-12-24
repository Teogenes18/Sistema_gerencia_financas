import Router from './router/Router';
import { PreferencesProvider } from './context/PreferencesContext';

// Fonte Inter, só os caracteres latinos (português incluído), embutida no app: funciona sem internet.
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';

import './style.css';

// Cores e tema (claro e escuro): src/theme/. O contraste de cada cor é conferido em
// tests/renderer/theme.test.js (WCAG AA).
export default function App() {
  return (
    <PreferencesProvider>
      {/* Área principal da página, para leitores de tela (as janelas abrem fora dela, como diálogos). */}
      <main>
        <Router />
      </main>
    </PreferencesProvider>
  );
}

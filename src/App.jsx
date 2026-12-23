import { ThemeProvider, createTheme } from '@mui/material/styles';
import Router from './router/Router';

import '@fontsource/roboto/300.css';
import '@fontsource/roboto/400.css';
import '@fontsource/roboto/500.css';
import '@fontsource/roboto/700.css';

import './style.css';

// Tema com contraste suficiente (WCAG AA, 4,5:1) para texto branco nos botões e chips.
// As cores padrão do MUI para "info" (#0288d1, 3,9:1) e "warning" (#ed6c02, 3,1:1)
// ficavam abaixo do mínimo, como no botão "Gráficos" e no "Restaurar e substituir".
const theme = createTheme({
  palette: {
    // Azul principal um tom mais escuro: o padrão (#1976d2) ficava em 4,3:1 sobre o fundo
    // das telas (#f6f8fa), nos botões de texto como "Voltar".
    primary: { main: '#1565c0' }, // 5,4:1 sobre o fundo das telas
    info: { main: '#0277bd' }, // 4,8:1 com texto branco
    warning: { main: '#b45309' } // 5,0:1 com texto branco
  }
});

export default function App() {
  return (
    <ThemeProvider theme={theme}>
      {/* Área principal da página, para leitores de tela (as janelas abrem fora dela, como diálogos). */}
      <main>
        <Router />
      </main>
    </ThemeProvider>
  );
}

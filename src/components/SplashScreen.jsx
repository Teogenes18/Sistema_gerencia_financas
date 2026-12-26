import Box from '@mui/material/Box';
import LogoMark from './LogoMark';

/** Tamanho da marca no centro: o mesmo do primeiro quadro da abertura (Welcome.jsx). */
export const SPLASH_MARK_SIZE = 176;

/**
 * Enquanto o app confere o login guardado: a marca parada no centro, sobre o azul-petróleo.
 * É a mesma imagem da tela de abertura do Android e o primeiro quadro da animação de
 * boas-vindas, então não há corte entre uma e outra.
 */
export default function SplashScreen() {
  return (
    <Box
      role="status"
      aria-label="Carregando"
      sx={(theme) => ({
        minHeight: '100vh',
        bgcolor: theme.palette.app.hero,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      })}
    >
      <LogoMark size={SPLASH_MARK_SIZE} title="Gerenciador de Finanças, carregando" />
    </Box>
  );
}

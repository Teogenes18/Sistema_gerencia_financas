import { useMediaQuery, useTheme } from '@mui/material';

/**
 * Tela de celular (menos de 600 px de largura, o "sm" do tema)? Abaixo disso o app usa
 * a interface de celular: barra de navegação inferior, botão "+" e janelas em tela cheia.
 */
export function useIsMobile() {
  const theme = useTheme();
  return useMediaQuery(theme.breakpoints.down('sm'));
}

export default useIsMobile;

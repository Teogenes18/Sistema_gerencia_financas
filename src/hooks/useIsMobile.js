import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

/**
 * Tela de celular (menos de 600 px de largura, o "sm" do tema)? Abaixo disso o app usa
 * a interface de celular: barra de navegação inferior, botão "+" e janelas em tela cheia.
 */
export function useIsMobile() {
  const theme = useTheme();
  // noSsr: já no primeiro desenho da tela. Sem isso, a tela aparecia por um instante com a
  // interface de computador, mais larga, e o celular alargava a página (rolagem para os lados).
  return useMediaQuery(theme.breakpoints.down('sm'), { noSsr: true });
}

export default useIsMobile;

import Dialog from '@mui/material/Dialog';
import { useIsMobile } from '../hooks/useIsMobile';

/**
 * Janela que ocupa a tela inteira no celular (mais espaço para os campos, e o teclado
 * não esconde o botão de salvar) e fica como uma janela comum no computador.
 */
export default function ResponsiveDialog(props) {
  const isMobile = useIsMobile();
  return <Dialog fullScreen={isMobile} {...props} />;
}

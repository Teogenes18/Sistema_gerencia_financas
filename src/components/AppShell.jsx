import { Box } from '@mui/material';
import { useIsMobile } from '../hooks/useIsMobile';
import MobileNav, { MOBILE_NAV_HEIGHT } from './MobileNav';
import TopBar from './TopBar';

/**
 * Moldura das telas de quem está conectado. No computador, a barra superior com o
 * menu; no celular, a barra de navegação inferior, com espaço reservado embaixo
 * para ela não cobrir o conteúdo.
 */
export default function AppShell({ children }) {
  const isMobile = useIsMobile();
  if (!isMobile) {
    return (
      <>
        <TopBar />
        {children}
      </>
    );
  }
  return (
    <>
      <Box sx={{ pb: `calc(${MOBILE_NAV_HEIGHT + 16}px + env(safe-area-inset-bottom))` }}>{children}</Box>
      <MobileNav />
    </>
  );
}

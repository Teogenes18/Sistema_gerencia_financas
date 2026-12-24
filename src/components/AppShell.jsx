import { Box } from '@mui/material';
import { useIsMobile } from '../hooks/useIsMobile';
import MobileNav, { MOBILE_NAV_HEIGHT } from './MobileNav';

/**
 * Moldura das telas de quem está conectado. No celular, acrescenta a barra de
 * navegação inferior e reserva espaço embaixo para ela não cobrir o conteúdo.
 */
export default function AppShell({ children }) {
  const isMobile = useIsMobile();
  if (!isMobile) return children;
  return (
    <>
      <Box sx={{ pb: `calc(${MOBILE_NAV_HEIGHT + 16}px + env(safe-area-inset-bottom))` }}>{children}</Box>
      <MobileNav />
    </>
  );
}

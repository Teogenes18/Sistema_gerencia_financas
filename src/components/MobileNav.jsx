import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import BottomNavigation from '@mui/material/BottomNavigation';
import BottomNavigationAction from '@mui/material/BottomNavigationAction';
import Divider from '@mui/material/Divider';
import ListItemIcon from '@mui/material/ListItemIcon';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import AccountBalance from '@mui/icons-material/AccountBalance';
import BarChartIcon from '@mui/icons-material/BarChart';
import BackupIcon from '@mui/icons-material/Backup';
import CategoryIcon from '@mui/icons-material/Category';
import CloudSync from '@mui/icons-material/CloudSync';
import DarkMode from '@mui/icons-material/DarkMode';
import LightMode from '@mui/icons-material/LightMode';
import HomeIcon from '@mui/icons-material/Home';
import Logout from '@mui/icons-material/Logout';
import HelpOutline from '@mui/icons-material/HelpOutline';
import HelpDialog from './HelpDialog';
import MoreHoriz from '@mui/icons-material/MoreHoriz';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';

const PAGES = [
  { path: '/home', label: 'Início', icon: <HomeIcon /> },
  { path: '/bank', label: 'Bancos', icon: <AccountBalance /> },
  { path: '/categories', label: 'Categorias', icon: <CategoryIcon /> },
  { path: '/charts', label: 'Gráficos', icon: <BarChartIcon /> }
];
const MORE = ['/sincronizacao', '/backup'];

/** Altura da barra (sem a área segura do aparelho): o conteúdo precisa desse espaço embaixo. */
export const MOBILE_NAV_HEIGHT = 64;

/**
 * Barra de navegação inferior do celular: as telas principais ao alcance do polegar e,
 * em "Mais", Sincronização, Backup, o modo claro/escuro e Sair.
 */
export default function MobileNav() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { logout } = useAuth();
  const { mode, toggleMode } = usePreferences();
  const [moreAnchor, setMoreAnchor] = useState(null);
  const [helpOpen, setHelpOpen] = useState(false);

  const current = PAGES.some((p) => p.path === pathname) ? pathname : MORE.includes(pathname) ? 'mais' : false;

  const go = (path) => {
    setMoreAnchor(null);
    navigate(path);
  };

  const leave = async () => {
    setMoreAnchor(null);
    const result = await logout();
    navigate('/login', { state: result && result.message ? { notice: result.message } : undefined });
  };

  return (
    <Paper
      component="nav"
      aria-label="Navegação principal"
      elevation={8}
      sx={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: (theme) => theme.zIndex.appBar, pb: 'env(safe-area-inset-bottom)' }}
    >
      <BottomNavigation
        showLabels
        value={current}
        onChange={(event, value) => {
          if (value === 'mais') setMoreAnchor(event.currentTarget);
          else go(value);
        }}
        sx={{ height: MOBILE_NAV_HEIGHT }}
      >
        {PAGES.map((page) => (
          <BottomNavigationAction key={page.path} value={page.path} label={page.label} icon={page.icon} sx={{ minWidth: 0, px: 0.25 }} />
        ))}
        <BottomNavigationAction value="mais" label="Mais" icon={<MoreHoriz />} aria-haspopup="menu" sx={{ minWidth: 0, px: 0.25 }} />
      </BottomNavigation>

      <Menu
        anchorEl={moreAnchor}
        open={Boolean(moreAnchor)}
        onClose={() => setMoreAnchor(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <MenuItem onClick={() => go('/sincronizacao')} sx={{ minHeight: 48 }}>
          <ListItemIcon><CloudSync fontSize="small" /></ListItemIcon>
          Sincronização
        </MenuItem>
        <MenuItem onClick={() => go('/backup')} sx={{ minHeight: 48 }}>
          <ListItemIcon><BackupIcon fontSize="small" /></ListItemIcon>
          Backup
        </MenuItem>
        <MenuItem
          onClick={() => {
            setMoreAnchor(null);
            toggleMode();
          }}
          sx={{ minHeight: 48 }}
        >
          <ListItemIcon>{mode === 'dark' ? <LightMode fontSize="small" /> : <DarkMode fontSize="small" />}</ListItemIcon>
          {mode === 'dark' ? 'Modo claro' : 'Modo escuro'}
        </MenuItem>
        <MenuItem
          onClick={() => {
            setMoreAnchor(null);
            setHelpOpen(true);
          }}
          sx={{ minHeight: 48 }}
        >
          <ListItemIcon><HelpOutline fontSize="small" /></ListItemIcon>
          Ajuda e sugestões
        </MenuItem>
        <Divider />
        <MenuItem onClick={leave} sx={{ minHeight: 48, color: 'error.main' }}>
          <ListItemIcon><Logout fontSize="small" color="error" /></ListItemIcon>
          Sair
        </MenuItem>
      </Menu>
      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </Paper>
  );
}

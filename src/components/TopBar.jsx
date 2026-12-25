import { useState } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import BackupIcon from '@mui/icons-material/Backup';
import CloudSync from '@mui/icons-material/CloudSync';
import DarkMode from '@mui/icons-material/DarkMode';
import LightMode from '@mui/icons-material/LightMode';
import Logout from '@mui/icons-material/Logout';
import HelpOutline from '@mui/icons-material/HelpOutline';
import HelpDialog from './HelpDialog';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import BrandMark from './BrandMark';

export const NAV_PAGES = [
  { path: '/home', label: 'Início' },
  { path: '/bank', label: 'Bancos' },
  { path: '/categories', label: 'Categorias' },
  { path: '/charts', label: 'Gráficos' }
];

/**
 * Barra superior das telas de quem está conectado (no computador e no tablet):
 * o nome do app, o menu das telas principais, Sincronização, Backup, o modo
 * claro/escuro e Sair. No celular, quem faz isso é a barra inferior (MobileNav).
 */
export default function TopBar() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { logout } = useAuth();
  const { mode, toggleMode } = usePreferences();
  const themeLabel = mode === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro';
  // Telas largas (1200 px ou mais): Sincronização, Backup e Sair com o nome escrito. Abaixo
  // disso, só o ícone (o nome aparece na dica e é lido pelo leitor de tela), para a barra
  // caber numa linha.
  const wide = useMediaQuery(useTheme().breakpoints.up('lg'), { noSsr: true });
  const iconButtonSx = { width: 44, height: 44, border: 1, borderColor: 'divider' };
  const [helpOpen, setHelpOpen] = useState(false);

  const leave = async () => {
    const result = await logout();
    navigate('/login', { state: result && result.message ? { notice: result.message } : undefined });
  };

  return (
    <Box component="header" sx={{ bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider' }}>
      <Stack
        direction="row"
        alignItems="center"
        flexWrap="wrap"
        useFlexGap
        sx={{ maxWidth: 1200, mx: 'auto', px: 3, py: 1.25, columnGap: 3, rowGap: 1 }}
      >
        <Stack direction="row" spacing={1.25} alignItems="center">
          <BrandMark size={36} />
          <Typography component="p" sx={{ fontWeight: 700, fontSize: 16, whiteSpace: 'nowrap' }}>
            Gerenciador de Finanças
          </Typography>
        </Stack>

        <Box component="nav" aria-label="Navegação principal" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, flex: '1 1 auto' }}>
          {NAV_PAGES.map((page) => {
            const active = pathname === page.path;
            return (
              <Button
                key={page.path}
                component={RouterLink}
                to={page.path}
                aria-current={active ? 'page' : undefined}
                sx={(theme) => ({
                  minHeight: 40,
                  px: 1.75,
                  color: active ? theme.palette.app.accentInk : theme.palette.text.secondary,
                  bgcolor: active ? theme.palette.app.accentSoft : 'transparent',
                  fontWeight: active ? 700 : 500,
                  '&:hover': { bgcolor: theme.palette.app.accentSoft, color: theme.palette.app.accentInk }
                })}
              >
                {page.label}
              </Button>
            );
          })}
        </Box>

        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          {wide ? (
            <>
              <Button variant="outlined" color="inherit" startIcon={<CloudSync />} onClick={() => navigate('/sincronizacao')}>
                Sincronização
              </Button>
              <Button variant="outlined" color="inherit" startIcon={<BackupIcon />} onClick={() => navigate('/backup')}>
                Backup
              </Button>
            </>
          ) : (
            <>
              <Tooltip title="Sincronização">
                <IconButton aria-label="Sincronização" onClick={() => navigate('/sincronizacao')} sx={iconButtonSx}>
                  <CloudSync />
                </IconButton>
              </Tooltip>
              <Tooltip title="Backup">
                <IconButton aria-label="Backup" onClick={() => navigate('/backup')} sx={iconButtonSx}>
                  <BackupIcon />
                </IconButton>
              </Tooltip>
            </>
          )}
          <Tooltip title="Ajuda e sugestões">
            <IconButton aria-label="Ajuda e sugestões" onClick={() => setHelpOpen(true)} sx={iconButtonSx}>
              <HelpOutline />
            </IconButton>
          </Tooltip>
          <Tooltip title={themeLabel}>
            <IconButton aria-label={themeLabel} onClick={toggleMode} sx={iconButtonSx}>
              {mode === 'dark' ? <LightMode /> : <DarkMode />}
            </IconButton>
          </Tooltip>
          {wide ? (
            <Button variant="outlined" color="inherit" startIcon={<Logout />} onClick={leave}>
              Sair
            </Button>
          ) : (
            <Tooltip title="Sair">
              <IconButton aria-label="Sair" onClick={leave} sx={iconButtonSx}>
                <Logout />
              </IconButton>
            </Tooltip>
          )}
        </Stack>
      </Stack>
      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </Box>
  );
}

import Button from '@mui/material/Button';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import BugReportOutlined from '@mui/icons-material/BugReportOutlined';
import LightbulbOutlined from '@mui/icons-material/LightbulbOutlined';
import MailOutline from '@mui/icons-material/MailOutline';
import MenuBookOutlined from '@mui/icons-material/MenuBookOutlined';
import ResponsiveDialog from './ResponsiveDialog';
import { CONTACT_EMAIL } from '../core/helpLinks';
import { openHelpLink } from '../services/HelpService';

const OPTIONS = [
  { name: 'problema', label: 'Encontrei um problema', icon: <BugReportOutlined /> },
  { name: 'sugestao', label: 'Tenho uma sugestão', icon: <LightbulbOutlined /> },
  { name: 'contato', label: 'Escrever para a equipe', icon: <MailOutline /> },
  { name: 'manual', label: 'Manual de uso', icon: <MenuBookOutlined /> }
];

/**
 * "Ajuda e sugestões": os formulários de problemas e de sugestões (no GitHub), o e-mail da
 * equipe e o manual. Os links ficam em src/core/helpLinks.js.
 */
export default function HelpDialog({ open, onClose }) {
  return (
    <ResponsiveDialog open={open} onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="ajuda-titulo">
      <DialogTitle id="ajuda-titulo">Ajuda e sugestões</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Encontrou um problema ou tem uma ideia para o app? Conte para a equipe.
        </Typography>
        <Stack spacing={1.25}>
          {OPTIONS.map((option) => (
            <Button
              key={option.name}
              variant="outlined"
              color="inherit"
              size="large"
              startIcon={option.icon}
              onClick={() => openHelpLink(option.name)}
              sx={{ justifyContent: 'flex-start' }}
            >
              {option.label}
            </Button>
          ))}
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
          Os formulários ficam no GitHub e pedem uma conta lá. Sem conta, escreva para{' '}
          <Link component="button" type="button" onClick={() => openHelpLink('contato')} sx={{ verticalAlign: 'baseline' }}>
            {CONTACT_EMAIL}
          </Link>
          .
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
          Seus dados: veja a{' '}
          <Link component="button" type="button" onClick={() => openHelpLink('privacidade')} sx={{ verticalAlign: 'baseline' }}>
            Política de Privacidade
          </Link>
          .
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Fechar</Button>
      </DialogActions>
    </ResponsiveDialog>
  );
}

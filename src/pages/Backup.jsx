import { useState } from 'react';
import { useNavigate } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import ArrowBack from '@mui/icons-material/ArrowBack';
import BackupIcon from '@mui/icons-material/Backup';
import CloudDownload from '@mui/icons-material/CloudDownload';
import Restore from '@mui/icons-material/Restore';
import { backupService } from '../services/BackupService';
import { isWebPlatform } from '../platform/RepositoryFactory';

const formatDateTime = (iso) => {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return 'data desconhecida';
  return `${date.toLocaleDateString('pt-BR')} às ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
};

/**
 * Backup e restauração dos dados da pessoa conectada: categorias próprias,
 * bancos e transações. Os dados de outras pessoas do mesmo computador não
 * entram no arquivo nem são alterados ao restaurar.
 */
export default function Backup() {
  const navigate = useNavigate();
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);

  const handleBackup = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await backupService.createBackup();
      if (!result.canceled) setMessage({ severity: result.success ? 'success' : 'error', text: result.message });
    } catch (error) {
      console.error(error);
      setMessage({ severity: 'error', text: 'Erro ao salvar o backup.' });
    } finally {
      setBusy(false);
    }
  };

  const handleChoose = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await backupService.chooseBackupToRestore();
      if (result.canceled) return;
      if (result.success) setPending(result);
      else setMessage({ severity: 'error', text: result.message, details: result.errors });
    } catch (error) {
      console.error(error);
      setMessage({ severity: 'error', text: 'Erro ao ler o backup.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    setBusy(true);
    try {
      const result = await backupService.restoreBackup(pending.token);
      setPending(null);
      setMessage({ severity: result.success ? 'success' : 'error', text: result.message, details: result.errors });
    } catch (error) {
      console.error(error);
      setMessage({ severity: 'error', text: 'Erro ao restaurar o backup. Nada foi alterado.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Box mb={4}>
        <Stack direction="row" spacing={1} alignItems="center">
          <BackupIcon color="primary" fontSize="large" />
          <Typography variant="h4" component="h1" fontWeight={600}>
            Backup e restauração
          </Typography>
        </Stack>
        <Typography variant="body1" color="text.secondary">
          Guarde uma cópia dos seus dados em um arquivo e recupere-os quando precisar, inclusive em outro computador.
        </Typography>
      </Box>

      {message && (
        <Alert severity={message.severity} sx={{ mb: 3 }} onClose={() => setMessage(null)}>
          {message.text}
          {message.details?.length > 0 && (
            <Box component="ul" sx={{ m: 0, mt: 1, pl: 3 }}>
              {message.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </Box>
          )}
        </Alert>
      )}

      <Stack spacing={3}>
        <Paper elevation={2} sx={{ p: 3 }}>
          <Typography variant="h6" component="h2" gutterBottom>
            Fazer backup
          </Typography>
          <Typography variant="body2" color="text.secondary" paragraph>
            Salva num arquivo as suas transações, bancos e categorias próprias. A senha não vai no arquivo. Guarde-o num
            lugar seguro (um pen drive ou uma nuvem): quem tiver o arquivo consegue ver os seus dados financeiros.
            {isWebPlatform()
              ? ' O arquivo é baixado pelo navegador.'
              : ' Os dados do app ficam criptografados com uma chave da sua conta do Windows; por isso, este arquivo é também um jeito de levar os dados para outro computador.'}
          </Typography>
          <Button variant="contained" startIcon={<CloudDownload />} onClick={handleBackup} disabled={busy}>
            Fazer backup
          </Button>
        </Paper>

        <Paper elevation={2} sx={{ p: 3 }}>
          <Typography variant="h6" component="h2" gutterBottom>
            Restaurar backup
          </Typography>
          <Typography variant="body2" color="text.secondary" paragraph>
            Substitui os seus dados atuais pelos do arquivo. Antes de restaurar, o app mostra o que o backup contém e pede
            confirmação, e guarda automaticamente uma cópia de segurança de tudo como está agora{isWebPlatform() ? ' (no navegador)' : ''}.
          </Typography>
          <Button variant="outlined" startIcon={<Restore />} onClick={handleChoose} disabled={busy}>
            Escolher arquivo de backup
          </Button>
        </Paper>
      </Stack>

      <Box mt={3}>
        <Button variant="text" startIcon={<ArrowBack />} onClick={() => navigate('/home')}>
          Voltar para o Dashboard
        </Button>
      </Box>

      {pending && (
        <Dialog open onClose={() => setPending(null)} fullWidth maxWidth="sm">
          <DialogTitle>Restaurar este backup?</DialogTitle>
          <DialogContent dividers>
            <Typography gutterBottom>
              Arquivo <strong>{pending.fileName}</strong>, feito em {formatDateTime(pending.summary.createdAt)}.
            </Typography>
            <Table size="small" sx={{ my: 2 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Dados</TableCell>
                  <TableCell align="right">Hoje</TableCell>
                  <TableCell align="right">No backup</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {[
                  ['Transações', 'transactions'],
                  ['Bancos', 'banks'],
                  ['Categorias próprias', 'categories']
                ].map(([label, key]) => (
                  <TableRow key={key}>
                    <TableCell>{label}</TableCell>
                    <TableCell align="right">{pending.current[key]}</TableCell>
                    <TableCell align="right">{pending.summary[key]}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Alert severity="warning">
              Os seus dados atuais serão substituídos pelos do backup. O que você lançou depois da data do backup deixará de
              aparecer. Uma cópia de segurança de tudo é guardada antes, na pasta de dados do app.
            </Alert>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setPending(null)} color="inherit">
              Cancelar
            </Button>
            <Button onClick={handleRestore} variant="contained" color="warning" disabled={busy}>
              {busy ? 'Restaurando...' : 'Restaurar e substituir'}
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </Container>
  );
}

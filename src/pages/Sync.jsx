import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ArrowBack from '@mui/icons-material/ArrowBack';
import CloudSync from '@mui/icons-material/CloudSync';
import CloudUpload from '@mui/icons-material/CloudUpload';
import Key from '@mui/icons-material/Key';
import Logout from '@mui/icons-material/Logout';
import SyncIcon from '@mui/icons-material/Sync';
import DeleteForever from '@mui/icons-material/DeleteForever';
import { useAuth } from '../context/AuthContext';
import { cloudService } from '../services/CloudService';
import ResponsiveDialog from '../components/ResponsiveDialog';
import PasswordField from '../components/PasswordField';

const STATUS_REFRESH_MS = 3000;

const formatDateTime = (iso) => {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return `${date.toLocaleDateString('pt-BR')} às ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
};

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * Sincronização com a nuvem: conectar a conta deste computador a uma conta da nuvem
 * (e-mail e senha), ver a situação, sincronizar, trocar a senha, reenviar tudo e
 * desconectar. Quem fala com a nuvem é o processo principal (src/desktop/cloud.js).
 */
export default function Sync() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [status, setStatus] = useState(null);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [dialog, setDialog] = useState(null); // 'password' | 'resend' | 'signout' | 'delete'
  const [deletion, setDeletion] = useState({ senha: '', entendi: false });
  const [passwords, setPasswords] = useState({ atual: '', nova: '', confirmar: '' });

  const refresh = useCallback(async () => {
    try {
      setStatus(await cloudService.status());
    } catch (error) {
      console.error(error);
      setStatus({ available: false, connected: false });
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, STATUS_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  /** Roda uma ação da nuvem, mostra a mensagem e atualiza a situação. */
  const run = async (action, fallback) => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await action();
      setMessage({ severity: result.success ? 'success' : 'error', text: result.message });
      return result;
    } catch (error) {
      console.error(error);
      setMessage({ severity: 'error', text: fallback });
      return { success: false };
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const connect = async (create) => {
    const result = await run(
      () => (create ? cloudService.signUp(email, senha) : cloudService.signIn(email, senha)),
      'Não foi possível conectar à nuvem.'
    );
    if (result.success) setSenha('');
  };

  const changePassword = async () => {
    if (passwords.nova !== passwords.confirmar) {
      setMessage({ severity: 'error', text: 'A confirmação não é igual à nova senha.' });
      return;
    }
    const result = await run(() => cloudService.changePassword(passwords.atual, passwords.nova), 'Não foi possível trocar a senha.');
    if (result.success) {
      setDialog(null);
      setPasswords({ atual: '', nova: '', confirmar: '' });
    }
  };

  const closeDeletion = () => {
    setDialog(null);
    setDeletion({ senha: '', entendi: false });
  };

  /** Exclui a conta da nuvem (LGPD). Na web, a conta do app é a da nuvem: a pessoa sai do app. */
  const deleteAccount = async () => {
    const web = status && status.web;
    const result = await run(() => cloudService.deleteAccount(deletion.senha), 'Não foi possível excluir a conta.');
    if (!result.success) return;
    closeDeletion();
    // Na web, a conta do app era a da nuvem: a pessoa sai, e o login mostra o aviso.
    if (web) await logout({ notice: result.message });
  };

  const confirmDialog = async (action, fallback) => {
    setDialog(null);
    await run(action, fallback);
  };

  return (
    <Container maxWidth="md" sx={{ py: { xs: 2, sm: 4 }, px: { xs: 2, sm: 3 } }}>
      <Box mb={4}>
        <Stack direction="row" spacing={1} alignItems="center">
          <CloudSync color="primary" fontSize="large" />
          <Typography variant="h4" component="h1" fontWeight={600} sx={{ fontSize: { xs: '1.75rem', sm: '2.125rem' } }}>
            Sincronização
          </Typography>
        </Stack>
        <Typography variant="body1" color="text.secondary">
          {status && status.web
            ? 'Na versão web, a sua conta do app é a conta da nuvem: tudo o que você faz aqui aparece nos seus computadores.'
            : 'Use os mesmos dados em outros computadores. Eles continuam guardados neste computador e funcionam sem internet.'}
        </Typography>
      </Box>

      {message && (
        <Alert severity={message.severity} sx={{ mb: 3 }} onClose={() => setMessage(null)}>
          {message.text}
        </Alert>
      )}

      {!status && (
        <Box display="flex" justifyContent="center" py={4}>
          <CircularProgress aria-label="Carregando a situação da sincronização" />
        </Box>
      )}

      {status && !status.available && (
        <Alert severity="info">A sincronização não está disponível nesta versão do app.</Alert>
      )}

      {status && status.available && !status.connected && (
        <Paper elevation={2} sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography variant="h6" component="h2" gutterBottom>
            Conectar à nuvem
          </Typography>
          <Typography variant="body2" color="text.secondary" paragraph>
            Crie uma conta na nuvem (grátis) ou entre com a que você já criou em outro computador. Ao entrar num segundo
            computador, os dados dos dois se juntam. Os dados viajam por conexão segura e só a sua conta tem acesso a eles.
          </Typography>
          <Box
            component="form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              connect(false);
            }}
          >
            <Stack spacing={2}>
              <TextField label="E-mail da nuvem" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} fullWidth />
              <PasswordField
                label="Senha da nuvem"
                autoComplete="current-password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                helperText="Ao criar a conta: ao menos 8 caracteres, com letras e números."
                fullWidth
              />
              <Alert severity="warning">
                Guarde bem esta senha. A nuvem não envia e-mails, então não existe "esqueci a senha". Se esquecer, crie
                outra conta e use "Reenviar tudo para a nuvem": nada se perde, porque os dados estão neste computador.
              </Alert>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <Button type="submit" variant="contained" startIcon={<CloudSync />} disabled={busy}>
                  Entrar
                </Button>
                <Button variant="outlined" startIcon={<CloudUpload />} onClick={() => connect(true)} disabled={busy}>
                  Criar conta na nuvem
                </Button>
              </Stack>
            </Stack>
          </Box>
        </Paper>
      )}

      {status && status.available && status.connected && (
        <Stack spacing={3}>
          <Paper elevation={2} sx={{ p: { xs: 2, sm: 3 } }}>
            <Typography variant="h6" component="h2" gutterBottom>
              Conectado
            </Typography>
            <Typography variant="body1" sx={{ wordBreak: 'break-word' }}>
              Conta da nuvem: <strong>{status.email}</strong>
            </Typography>
            <Box role="status" aria-live="polite" my={2}>
              {status.syncing ? (
                <Typography variant="body2">Sincronizando…</Typography>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  {formatDateTime(status.lastSyncAt)
                    ? `Última sincronização: ${formatDateTime(status.lastSyncAt)}.`
                    : 'Ainda não sincronizou desde que o app foi aberto.'}{' '}
                  {status.pending ? `${plural(status.pending, 'alteração aguarda', 'alterações aguardam')} envio.` : 'Tudo enviado.'}
                </Typography>
              )}
              {status.lastError && (
                <Alert severity="warning" sx={{ mt: 1 }}>
                  {status.lastError}
                </Alert>
              )}
              {status.failed > 0 && (
                <Alert severity="warning" sx={{ mt: 1 }}>
                  {plural(status.failed, 'alteração foi recusada', 'alterações foram recusadas')} pela nuvem e continua(m) só neste
                  computador. Se o problema continuar, fale com a equipe do app.
                </Alert>
              )}
            </Box>
            <Button variant="contained" startIcon={<SyncIcon />} onClick={() => run(() => cloudService.syncNow(), 'Erro ao sincronizar.')} disabled={busy}>
              Sincronizar agora
            </Button>
            <Typography variant="body2" color="text.secondary" mt={2}>
              O app sincroniza sozinho ao abrir, alguns segundos depois de cada alteração e a cada 5 minutos.
            </Typography>
          </Paper>

          <Paper elevation={2} sx={{ p: { xs: 2, sm: 3 } }}>
            <Typography variant="h6" component="h2" gutterBottom>
              Conta da nuvem
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} flexWrap="wrap" useFlexGap>
              <Button variant="outlined" startIcon={<Key />} onClick={() => setDialog('password')} disabled={busy}>
                Trocar senha da nuvem
              </Button>
              <Button variant="outlined" startIcon={<CloudUpload />} onClick={() => setDialog('resend')} disabled={busy}>
                Reenviar tudo para a nuvem
              </Button>
              {!status.web && (
                <Button variant="outlined" color="error" startIcon={<Logout />} onClick={() => setDialog('signout')} disabled={busy}>
                  Desconectar
                </Button>
              )}
            </Stack>
          </Paper>

          <Paper elevation={2} sx={{ p: { xs: 2, sm: 3 } }}>
            <Typography variant="h6" component="h2" gutterBottom>
              Excluir a conta
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {status.web
                ? 'Apaga a sua conta e todos os seus dados, na nuvem e neste navegador. Não dá para desfazer.'
                : 'Apaga a conta da nuvem e os dados guardados nela. Os dados deste computador continuam aqui. Não dá para desfazer.'}
            </Typography>
            <Button variant="outlined" color="error" startIcon={<DeleteForever />} onClick={() => setDialog('delete')} disabled={busy}>
              {status.web ? 'Excluir minha conta' : 'Excluir conta da nuvem'}
            </Button>
          </Paper>
        </Stack>
      )}

      <Box mt={3}>
        <Button variant="text" startIcon={<ArrowBack />} onClick={() => navigate('/home')}>
          Voltar para o Dashboard
        </Button>
      </Box>

      <ResponsiveDialog open={dialog === 'password'} onClose={() => setDialog(null)} fullWidth maxWidth="xs">
        <DialogTitle>Trocar senha da nuvem</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            <PasswordField label="Senha atual" autoComplete="current-password" value={passwords.atual} onChange={(e) => setPasswords({ ...passwords, atual: e.target.value })} fullWidth />
            <PasswordField label="Nova senha" autoComplete="new-password" helperText="Ao menos 8 caracteres, com letras e números." value={passwords.nova} onChange={(e) => setPasswords({ ...passwords, nova: e.target.value })} fullWidth />
            <PasswordField label="Confirme a nova senha" autoComplete="new-password" value={passwords.confirmar} onChange={(e) => setPasswords({ ...passwords, confirmar: e.target.value })} fullWidth />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDialog(null)}>Cancelar</Button>
          <Button variant="contained" onClick={changePassword} disabled={busy}>
            Trocar senha
          </Button>
        </DialogActions>
      </ResponsiveDialog>

      <Dialog open={dialog === 'resend'} onClose={() => setDialog(null)} fullWidth maxWidth="sm">
        <DialogTitle>Reenviar tudo para a nuvem?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Manda de novo todos os dados deste computador e recebe tudo o que está na nuvem. Use se a nuvem tiver perdido
            dados ou se você criou outra conta. Nada é apagado, e nada fica duplicado.
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDialog(null)}>Cancelar</Button>
          <Button variant="contained" onClick={() => confirmDialog(() => cloudService.resendAll(), 'Erro ao reenviar.')}>
            Reenviar tudo
          </Button>
        </DialogActions>
      </Dialog>

      <ResponsiveDialog open={dialog === 'delete'} onClose={closeDeletion} fullWidth maxWidth="sm" aria-labelledby="excluir-titulo">
        <DialogTitle id="excluir-titulo">{status && status.web ? 'Excluir a sua conta?' : 'Excluir a conta da nuvem?'}</DialogTitle>
        <DialogContent>
          <DialogContentText component="div">
            <p style={{ marginTop: 0 }}>
              Vão ser apagados <strong>para sempre</strong> a conta da nuvem <strong>{status && status.email}</strong> e todos
              os dados guardados nela: transações, bancos e categorias.
            </p>
            <p>
              {status && status.web
                ? 'Os dados deste navegador também são apagados, e você sai do app.'
                : 'Os dados deste computador continuam aqui. Outros aparelhos ligados a esta conta deixam de sincronizar.'}{' '}
              As cópias de segurança da nuvem que ainda tiverem os dados somem em até 30 dias.
            </p>
            <p>Quer guardar uma cópia antes? Use a tela Backup.</p>
          </DialogContentText>
          <Stack spacing={1.5} mt={1}>
            <PasswordField
              label="Senha da nuvem"
              autoComplete="current-password"
              value={deletion.senha}
              onChange={(e) => setDeletion({ ...deletion, senha: e.target.value })}
              fullWidth
            />
            <FormControlLabel
              control={<Checkbox checked={deletion.entendi} onChange={(e) => setDeletion({ ...deletion, entendi: e.target.checked })} />}
              label="Entendo que não dá para desfazer"
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={closeDeletion}>Cancelar</Button>
          <Button variant="contained" color="error" onClick={deleteAccount} disabled={busy || !deletion.entendi || !deletion.senha}>
            Excluir para sempre
          </Button>
        </DialogActions>
      </ResponsiveDialog>

      <Dialog open={dialog === 'signout'} onClose={() => setDialog(null)} fullWidth maxWidth="sm">
        <DialogTitle>Desconectar da nuvem?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Os dados continuam neste computador, e a sincronização para até você entrar de novo. Para entrar de novo, use
            o mesmo e-mail e a mesma senha da nuvem.
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDialog(null)}>Cancelar</Button>
          <Button variant="contained" color="error" onClick={() => confirmDialog(() => cloudService.signOut(), 'Erro ao desconectar.')}>
            Desconectar
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
}

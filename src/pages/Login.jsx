import { useForm } from 'react-hook-form';
import { useState } from 'react';
import { useNavigate, useLocation, Link as RouterLink } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useAuth } from '../context/AuthContext';
import AuthLayout from '../components/AuthLayout';
import PasswordField from '../components/PasswordField';

export default function Login() {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();
  const [apiMessage, setApiMessage] = useState('');
  const [messageSeverity, setMessageSeverity] = useState('info');
  const { login, userExists, notice: authNotice, clearNotice } = useAuth();
  const navigate = useNavigate();
  // Aviso deixado pelo "Sair" (na web: alterações guardadas no navegador sem enviar) ou pela
  // exclusão da conta. Ele some quando a pessoa entra de novo.
  const notice = useLocation().state?.notice || authNotice;

  const onSubmit = async (data) => {
    try {
      setApiMessage('');
      const result = await login(data);

      if (result.success) {
        clearNotice();
        // Navega na hora. Antes, um setTimeout de 1 s repetia esta navegação depois que a
        // tela inicial já estava aberta, e quem trocava de tela nesse intervalo voltava para ela.
        navigate('/home', { replace: true });
        return;
      }

      setApiMessage(result.message);
      setMessageSeverity('error');
    } catch (error) {
      console.error('Erro ao fazer login:', error);
      setMessageSeverity('error');
      setApiMessage('Erro ao tentar fazer login. Tente novamente.');
    }
  };

  return (
    <AuthLayout>
        <Stack spacing={3}>
          <Box>
            <Typography variant="h4" component="h1" gutterBottom>
              Entrar
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Acesse sua conta para acompanhar suas finanças.
            </Typography>
          </Box>

          <Box component="form" onSubmit={handleSubmit(onSubmit)} noValidate>
            <TextField
              label="E-mail"
              type="email"
              autoComplete="email"
              fullWidth
              margin="normal"
              {...register('email', {
                required: 'Por favor, preencha o e-mail',
                pattern: {
                  value: /^[^@\s]+@[^@\s]+\.[^@\s]+$/,
                  message: 'E-mail inválido'
                }
              })}
              error={Boolean(errors.email)}
              helperText={errors.email?.message}
            />

            <PasswordField
              label="Senha"
              autoComplete="current-password"
              fullWidth
              margin="normal"
              {...register('senha', {
                required: 'Por favor, preencha a senha'
              })}
              error={Boolean(errors.senha)}
              helperText={errors.senha?.message}
            />

            <Button
              type="submit"
              variant="contained"
              size="large"
              fullWidth
              sx={{ mt: 2 }}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Entrando...' : 'Entrar'}
            </Button>
          </Box>

          {notice && !apiMessage && (
            <Alert severity="warning" variant="outlined">
              {notice}
            </Alert>
          )}

          {apiMessage && (
            <Alert severity={messageSeverity} variant="outlined">
              {apiMessage}
            </Alert>
          )}

          {!userExists && (
            <Typography variant="body2" textAlign="center">
              Ainda não tem uma conta?{' '}
              <Link component={RouterLink} to="/register" underline="always">
                Cadastre-se
              </Link>
            </Typography>
          )}
        </Stack>
    </AuthLayout>
  );
}
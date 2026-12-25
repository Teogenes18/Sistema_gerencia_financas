import { useForm } from 'react-hook-form';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, Link as RouterLink } from 'react-router';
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

export default function Register() {
  const { register: registerForm, handleSubmit, formState: { errors, isSubmitting } } = useForm();
  const [apiMessage, setApiMessage] = useState('');
  const [messageSeverity, setMessageSeverity] = useState('info');
  const { register: registerUser, login, checkUserExists } = useAuth();
  const navigate = useNavigate();
  const redirectTimer = useRef(null);

  // Se a pessoa sair desta tela antes do redirecionamento (ex.: clicando em "Faça login"),
  // o redirecionamento agendado é cancelado, para não tirá-la da tela em que estiver.
  useEffect(() => () => clearTimeout(redirectTimer.current), []);

  const onSubmit = async (data) => {
    try {
      setApiMessage('');
      const result = await registerUser(data);
      setApiMessage(result.message);
      setMessageSeverity(result.success ? 'success' : 'error');

      if (result.success) {
        // Entra direto com o e-mail e a senha que a pessoa acabou de digitar (antes ela ia
        // para a tela de login e tinha que digitar tudo de novo).
        // No desktop, já existe uma conta neste computador: o login deixa de oferecer o
        // cadastro. (Antes do login: na web, checkUserExists também limpa o usuário.)
        await checkUserExists().catch(() => {});
        const entered = await login({ email: data.email, senha: data.senha }).catch(() => null);
        if (entered && entered.success) {
          navigate('/home', { replace: true });
          return;
        }
        // Se não der para entrar agora, a pessoa entra pela tela de login.
        redirectTimer.current = setTimeout(() => navigate('/login'), 1500);
      }
    } catch (error) {
      console.error('Erro ao cadastrar:', error);
      setMessageSeverity('error');
      setApiMessage('Erro ao tentar cadastrar. Tente novamente.');
    }
  };

  return (
    <AuthLayout>
        <Stack spacing={3}>
          <Box>
            <Typography variant="h4" component="h1" gutterBottom>
              Criar conta
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Crie sua conta para começar a organizar suas finanças.
            </Typography>
          </Box>

          <Box component="form" onSubmit={handleSubmit(onSubmit)} noValidate>
            <TextField
              label="Nome"
              fullWidth
              margin="normal"
              {...registerForm('nome', {
                required: 'Por favor, preencha o nome',
                minLength: {
                  value: 2,
                  message: 'Nome deve ter pelo menos 2 caracteres'
                }
              })}
              error={Boolean(errors.nome)}
              helperText={errors.nome?.message}
            />

            <TextField
              label="E-mail"
              type="email"
              fullWidth
              margin="normal"
              {...registerForm('email', {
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
              autoComplete="new-password"
              fullWidth
              margin="normal"
              placeholder="Mínimo 8 caracteres, com letras e números"
              {...registerForm('senha', {
                required: 'Por favor, preencha a senha',
                minLength: {
                  value: 8,
                  message: 'A senha deve ter no mínimo 8 caracteres'
                },
                validate: {
                  hasLetter: (value) =>
                    /[A-Za-z]/.test(value) || 'A senha deve conter letras',
                  hasNumber: (value) =>
                    /[0-9]/.test(value) || 'A senha deve conter números'
                }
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
              {isSubmitting ? 'Cadastrando...' : 'Cadastrar'}
            </Button>
          </Box>

          {apiMessage && (
            <Alert severity={messageSeverity} variant="outlined">
              {apiMessage}
            </Alert>
          )}

          <Typography variant="body2" textAlign="center">
            Já possui uma conta?{' '}
            <Link component={RouterLink} to="/login" underline="always">
              Faça login
            </Link>
          </Typography>
        </Stack>
    </AuthLayout>
  );
}
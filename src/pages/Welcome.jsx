import { useLayoutEffect, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router';
import { keyframes } from '@emotion/react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import { useAuth } from '../context/AuthContext';
import LogoMark from '../components/LogoMark';
import { SPLASH_MARK_SIZE } from '../components/SplashScreen';
import { HIGHLIGHTS } from '../components/AuthLayout';

const MARK_SIZE = 96;

// A animação: a moeda dá um pulo girando, brilha, e a marca sobe do centro (onde estava na
// tela de carregamento) para o topo, enquanto o resto aparece. Cerca de 1,7 s no total.
const pula = keyframes`
  0% { transform: none; }
  25% { transform: translateY(-16px); }
  50% { transform: translateY(-20px); }
  80% { transform: translateY(0) scaleY(0.9); }
  100% { transform: none; }
`;
const gira = keyframes`
  0%, 50%, 100% { transform: scaleX(1); }
  25%, 75% { transform: scaleX(0.06); }
`;
const brilha = keyframes`
  0% { opacity: 0; transform: scale(0.2); }
  40% { opacity: 1; transform: scale(1); }
  100% { opacity: 0; transform: scale(0.6); }
`;
const sobe = keyframes`
  from { transform: translateY(var(--abertura-dy, 0px)) scale(${SPLASH_MARK_SIZE / MARK_SIZE}); }
  to { transform: none; }
`;
const entra = keyframes`
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: none; }
`;

// A animação roda uma vez por abertura do app: quem volta do login para cá vê a tela pronta.
let alreadyPlayed = false;

const appear = (delay) => ({ animation: `${entra} 0.36s ease-out ${delay}s both` });

/**
 * Tela de boas-vindas, antes do login e do cadastro, para quem não está conectado.
 * Quem marcou "Continuar conectado" (web e Android) vai direto para o Início.
 */
export default function Welcome() {
  const { userExists } = useAuth();
  const [animate, setAnimate] = useState(() => !alreadyPlayed);
  const rootRef = useRef(null);
  const markRef = useRef(null);

  // A marca começa no centro da tela, onde a tela de carregamento a deixou: mede a distância
  // até o lugar dela no topo antes de desenhar (sem isso, ela daria um salto).
  useLayoutEffect(() => {
    alreadyPlayed = true;
    if (!animate || !markRef.current || !rootRef.current) return;
    const rect = markRef.current.getBoundingClientRect();
    const dy = window.innerHeight / 2 - (rect.top + rect.height / 2);
    rootRef.current.style.setProperty('--abertura-dy', `${Math.round(dy)}px`);
  }, [animate]);

  // Um toque, um clique ou uma tecla pula a animação.
  const skip = () => {
    if (animate) setAnimate(false);
  };

  // No computador com contas já criadas, quem abre o app quase sempre já tem conta.
  // Na web e no Android o app não sabe, e o convite para criar a conta vem primeiro.
  const actions = userExists
    ? [
        { to: '/login', label: 'Já tenho conta' },
        { to: '/register', label: 'Criar outra conta' }
      ]
    : [
        { to: '/register', label: 'Criar conta grátis' },
        { to: '/login', label: 'Já tenho conta' }
      ];

  const motion = (styles) => (animate ? styles : {});

  return (
    <Box
      ref={rootRef}
      data-testid="boas-vindas"
      data-animando={animate ? 'sim' : 'nao'}
      onPointerDown={skip}
      onKeyDown={skip}
      sx={(theme) => ({
        minHeight: '100vh',
        bgcolor: theme.palette.app.hero,
        color: theme.palette.app.heroText,
        display: 'flex',
        justifyContent: 'center',
        // Só na horizontal: numa tela muito baixa, dá para rolar até os botões.
        overflowX: 'hidden',
        '@media (prefers-reduced-motion: reduce)': {
          '& *': { animation: 'none !important' }
        }
      })}
    >
      <Box
        sx={{
          width: '100%',
          maxWidth: 440,
          minHeight: '100vh',
          boxSizing: 'border-box',
          px: 3.5,
          // Os espaços encolhem em telas baixas (a janela do computador tem uns 660 px de
          // altura), para tudo caber sem rolar; num celular comum ficam no tamanho cheio.
          pt: 'clamp(20px, calc(16vh - 64px), 72px)',
          pb: 'clamp(16px, 3vh, 28px)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: { md: 'center' }
        }}
      >
        <Box
          ref={markRef}
          sx={{
            alignSelf: 'center',
            width: MARK_SIZE,
            height: MARK_SIZE,
            flex: 'none',
            transformOrigin: '50% 50%',
            ...motion({ animation: `${sobe} 0.45s cubic-bezier(.2,.8,.2,1) 0.85s both` }),
            '& .logo-moeda': {
              transformBox: 'fill-box',
              transformOrigin: '50% 100%',
              ...motion({ animation: `${pula} 0.65s ease-in-out 0.2s both` })
            },
            '& .logo-face': {
              transformBox: 'fill-box',
              transformOrigin: '50% 50%',
              ...motion({ animation: `${gira} 0.55s linear 0.25s both` })
            },
            '& .logo-brilho': {
              transformBox: 'fill-box',
              transformOrigin: '50% 50%',
              ...motion({ animation: `${brilha} 0.35s ease-out 0.7s both` })
            }
          }}
        >
          <LogoMark size={MARK_SIZE} />
        </Box>
        <Typography component="p" sx={{ mt: 'clamp(8px, 2vh, 16px)', textAlign: 'center', fontSize: 17, fontWeight: 700, ...motion(appear(1)) }}>
          Gerenciador de Finanças
        </Typography>
        <Typography
          variant="h1"
          sx={{ mt: 'clamp(16px, calc(12vh - 40px), 64px)', fontSize: { xs: 31, md: 'clamp(26px, 4.6vh, 36px)' }, lineHeight: 1.18, fontWeight: 700, letterSpacing: '-0.02em', ...motion(appear(1.1)) }}
        >
          Suas finanças organizadas, em qualquer aparelho.
        </Typography>
        <Box
          component="ul"
          sx={(theme) => ({
            m: 0,
            mt: 'clamp(16px, 3vh, 28px)',
            p: 0,
            listStyle: 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: 'clamp(8px, 1.8vh, 14px)',
            color: theme.palette.app.heroMuted,
            fontSize: 15,
            ...motion(appear(1.2))
          })}
        >
          {HIGHLIGHTS.map((text) => (
            <Box component="li" key={text} sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
              <CheckCircleOutline aria-hidden="true" sx={(theme) => ({ color: theme.palette.app.heroText, fontSize: 22 })} />
              {text}
            </Box>
          ))}
        </Box>
        <Box sx={{ flex: { xs: '1 1 auto', md: '0 0 auto' }, minHeight: 'clamp(20px, 4vh, 40px)' }} />
        <Stack spacing={1.5} sx={motion(appear(1.3))}>
          {actions.map((action, index) => (
            <Button
              key={action.to}
              component={RouterLink}
              to={action.to}
              variant={index === 0 ? 'contained' : 'outlined'}
              disableElevation
              sx={(theme) => ({
                height: 52,
                borderRadius: 26,
                fontSize: 16,
                fontWeight: index === 0 ? 700 : 600,
                textTransform: 'none',
                ...(index === 0
                  ? { bgcolor: theme.palette.app.heroText, color: theme.palette.app.hero, '&:hover': { bgcolor: theme.palette.app.heroMuted } }
                  : { borderWidth: 1.5, borderColor: theme.palette.app.heroText, color: theme.palette.app.heroText, '&:hover': { borderWidth: 1.5, borderColor: theme.palette.app.heroText, bgcolor: theme.palette.app.heroTile } }),
                '&.Mui-focusVisible, &:focus-visible': { outline: `3px solid ${theme.palette.app.heroText}`, outlineOffset: 2 }
              })}
            >
              {action.label}
            </Button>
          ))}
          <Typography component="p" variant="body2" sx={(theme) => ({ pt: 0.5, textAlign: 'center', color: theme.palette.app.heroMuted })}>
            Grátis, com o código público
          </Typography>
        </Stack>
      </Box>
    </Box>
  );
}

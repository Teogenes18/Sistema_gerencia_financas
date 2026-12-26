import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import BrandMark from './BrandMark';

/** O que o app oferece: aparece no login, no cadastro e na tela de boas-vindas. */
export const HIGHLIGHTS = [
  'Funciona mesmo sem internet',
  'Sincroniza o computador, a web e o celular',
  'Só você vê os seus dados, com conexão segura'
];

/**
 * Moldura do login e do cadastro: à esquerda, a faixa colorida com o que o app
 * oferece; à direita, o formulário. No celular, a faixa vira um cabeçalho curto.
 */
export default function AuthLayout({ children }) {
  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: { xs: 'column', md: 'row' }, bgcolor: 'background.default' }}>
      <Box
        component="section"
        aria-label="Sobre o app"
        sx={(theme) => ({
          flex: { md: '1 1 0' },
          bgcolor: theme.palette.app.hero,
          color: theme.palette.app.heroText,
          px: { xs: 3, sm: 6, md: 7 },
          py: { xs: 3, md: 7 },
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 5
        })}
      >
        <Stack direction="row" spacing={1.5} alignItems="center">
          <BrandMark size={40} outlined />
          <Typography component="p" sx={{ fontWeight: 700, fontSize: 17 }}>Gerenciador de Finanças</Typography>
        </Stack>
        <Box sx={{ display: { xs: 'none', md: 'block' } }}>
          <Typography component="p" sx={{ fontSize: 38, lineHeight: 1.15, fontWeight: 700, letterSpacing: '-0.02em', maxWidth: 460 }}>
            Suas finanças organizadas, em qualquer aparelho.
          </Typography>
          <Box component="ul" sx={(theme) => ({ m: 0, mt: 3.5, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 1.75, color: theme.palette.app.heroMuted })}>
            {HIGHLIGHTS.map((text) => (
              <Box component="li" key={text} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, fontSize: 16 }}>
                <CheckCircleOutline aria-hidden="true" sx={(theme) => ({ color: theme.palette.app.heroText, fontSize: 22 })} />
                {text}
              </Box>
            ))}
          </Box>
        </Box>
        <Typography component="p" variant="body2" sx={(theme) => ({ display: { xs: 'none', md: 'block' }, color: theme.palette.app.heroMuted })}>
          Grátis, com o código público
        </Typography>
      </Box>
      <Box sx={{ flex: { md: '1 1 0' }, display: 'flex', alignItems: 'center', justifyContent: 'center', px: { xs: 2, sm: 4 }, py: { xs: 4, md: 7 } }}>
        <Box sx={{ width: '100%', maxWidth: 420 }}>{children}</Box>
      </Box>
    </Box>
  );
}

import { Alert, Box, Container, Paper, Stack, Typography } from '@mui/material';

/**
 * Mostrada quando as telas abrem fora do Electron (por exemplo, com
 * `npm run dev-parcel` direto no navegador). Ainda não há back-end para a web;
 * ele chega na Fase 2. Antes, o app ficava com a tela em branco.
 */
export default function PlatformUnavailable() {
  return (
    <Container maxWidth="sm" sx={{ py: 8 }}>
      <Paper elevation={3} sx={{ p: 4 }}>
        <Stack spacing={3}>
          <Box>
            <Typography variant="h4" component="h1" gutterBottom>
              Abra pelo aplicativo
            </Typography>
            <Typography variant="body1">
              O Gerenciador de Finanças guarda seus dados no computador e, por enquanto, funciona apenas como
              aplicativo desktop. A versão para navegador ainda não está disponível.
            </Typography>
          </Box>

          <Alert severity="info">
            <Typography variant="body2" gutterBottom>
              Para quem desenvolve, abra o aplicativo com um destes comandos:
            </Typography>
            <Typography variant="body2" component="div">
              <code>npm start</code> (versão compilada) ou <code>npm run dev</code> (com recarga automática)
            </Typography>
          </Alert>
        </Stack>
      </Paper>
    </Container>
  );
}

import { Box } from '@mui/material';

// No Parcel 2, `import logo from '...png'` não devolve o endereço da imagem (vira um objeto vazio
// e o logo não aparece). new URL(..., import.meta.url) é a forma padrão e funciona em outros empacotadores.
const logo = new URL('../../assets/logo.png', import.meta.url).href;

/**
 * Logo do app num quadrado claro: o desenho é escuro, e assim aparece também no modo
 * escuro e sobre a faixa colorida do login.
 */
export default function BrandMark({ size = 40 }) {
  return (
    <Box
      sx={{
        width: size,
        height: size,
        flex: 'none',
        borderRadius: `${Math.round(size / 4)}px`,
        bgcolor: '#FFFFFF',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden'
      }}
    >
      {/* alt vazio: o nome do app aparece escrito ao lado, e o leitor de tela não o repete. */}
      <Box component="img" src={logo} alt="" data-testid="logo-app" sx={{ width: '78%', height: '78%', objectFit: 'contain' }} />
    </Box>
  );
}

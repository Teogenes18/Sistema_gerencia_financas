import { Box } from '@mui/material';

// No Parcel 2, `import logo from '...svg'` não devolve o endereço da imagem. new URL(...,
// import.meta.url) é a forma padrão e funciona em outros empacotadores.
const logo = new URL('../../assets/logo.svg', import.meta.url).href;

/**
 * A logo do app (assets/logo.svg): o F de Finanças com a moeda, no quadrado azul-petróleo.
 * outlined: um contorno claro, para quando o fundo é da mesma cor (faixa do login).
 */
export default function BrandMark({ size = 40, outlined = false }) {
  return (
    // alt vazio: o nome do app aparece escrito ao lado, e o leitor de tela não o repete.
    <Box
      component="img"
      src={logo}
      alt=""
      data-testid="logo-app"
      sx={{
        width: size,
        height: size,
        flex: 'none',
        display: 'block',
        borderRadius: `${Math.round(size * 0.24)}px`,
        boxShadow: outlined ? '0 0 0 1px rgba(255, 255, 255, 0.28)' : 'none'
      }}
    />
  );
}

/**
 * A marca do app (o F e a moeda de R$ 1), sem o quadrado de fundo, desenhada aqui mesmo em
 * SVG para a abertura poder animar a moeda separada do F. É o mesmo desenho de
 * assets/logo-marca.svg: se a logo mudar, mude os dois.
 *
 * As classes `logo-moeda`, `logo-face` e `logo-brilho` são os pontos que a tela de
 * boas-vindas anima (src/pages/Welcome.jsx). O brilho fica invisível quando parado.
 */
export default function LogoMark({ size = 96, title = 'Gerenciador de Finanças' }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={title} style={{ display: 'block' }}>
      <rect x="24" y="20" width="13" height="58" rx="6.5" fill="#FFFFFF" />
      <rect x="24" y="20" width="48" height="13" rx="6.5" fill="#FFFFFF" />
      <rect x="24" y="42.5" width="32" height="13" rx="6.5" fill="#FFFFFF" />
      <g className="logo-moeda">
        <g className="logo-face">
          <path d="M53.5 66V73A14.5 8.2 0 0 0 82.5 73V66Z" fill="#B8860B" />
          <path
            d="M56.00 71.70V76.50M58.40 73.25V78.05M60.80 74.22V79.02M63.20 74.84V79.64M65.60 75.19V79.99M68.00 75.30V80.10M70.40 75.19V79.99M72.80 74.84V79.64M75.20 74.22V79.02M77.60 73.25V78.05M80.00 71.70V76.50"
            stroke="#F2D27A"
            strokeWidth="1"
            strokeLinecap="round"
          />
          <ellipse cx="68" cy="66" rx="14.5" ry="8.2" fill="#E8B83A" />
          <ellipse cx="68" cy="66" rx="8.70" ry="4.92" fill="#D7DDE3" stroke="#8F9BA8" strokeWidth="0.9" />
          <path d="M56.69 63.95A11.60 6.56 0 0 1 63.65 60.10" fill="none" stroke="#FFFFFF" strokeWidth="1.3" strokeLinecap="round" opacity="0.9" />
        </g>
      </g>
      <path className="logo-brilho" d="M86 50L87.6 54.4L92 56L87.6 57.6L86 62L84.4 57.6L80 56L84.4 54.4Z" fill="#F2D27A" opacity="0" />
    </svg>
  );
}

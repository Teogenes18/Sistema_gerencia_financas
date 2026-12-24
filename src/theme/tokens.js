/**
 * Cores do app (visual "azul-petróleo"), nos modos claro e escuro.
 *
 * Toda cor das telas vem daqui, pelo tema do MUI (src/theme/createAppTheme.js) ou,
 * nos gráficos, direto destes valores. O teste tests/renderer/theme.test.js confere o
 * contraste (WCAG AA): texto com pelo menos 4,5:1 sobre o fundo em que aparece e
 * bordas de campos com pelo menos 3:1. Ao trocar uma cor, rode `npm test`.
 */
export const TOKENS = {
  light: {
    background: '#EEF3F6', // fundo das telas: levemente azulado, em vez de branco puro
    surface: '#FFFFFF', // cartões e janelas
    surfaceAlt: '#F5F8FA',
    hero: '#0E4A5A', // faixa do resumo (saldo) e painel do login
    heroText: '#FFFFFF',
    heroMuted: '#C2DEE4',
    heroTile: 'rgba(255, 255, 255, 0.10)',
    primary: '#0F6B7A',
    primaryDark: '#0B5563',
    primaryLight: '#3E8F9B',
    onPrimary: '#FFFFFF',
    accentSoft: '#E0EFF2', // fundo dos ícones de categoria e do item ativo do menu
    accentInk: '#0E5866',
    text: '#10242B',
    muted: '#56676E',
    border: '#E1E8EC',
    inputBorder: '#7F9199',
    income: '#15803D',
    expense: '#B42318',
    warning: '#B45309',
    info: '#0277BD',
    pendingBg: '#FEF3C7',
    pendingInk: '#92400E'
  },
  dark: {
    background: '#0B1220',
    surface: '#131C2E',
    surfaceAlt: '#18233A',
    hero: '#0F3140',
    heroText: '#F1F5F9',
    heroMuted: '#A6CAD5',
    heroTile: 'rgba(255, 255, 255, 0.07)',
    primary: '#2DD4BF',
    primaryDark: '#14B8A6',
    primaryLight: '#5EEAD4',
    onPrimary: '#04201F',
    accentSoft: '#17304A',
    accentInk: '#7DE8D8',
    text: '#E6EDF5',
    muted: '#9AA8BC',
    border: '#22304A',
    inputBorder: '#5B6E8C',
    income: '#4ADE80',
    expense: '#F87171',
    warning: '#FBBF24',
    info: '#7DD3FC',
    pendingBg: '#3B2F12',
    pendingInk: '#FCD34D'
  }
};

/**
 * Cores dos gráficos. A paleta da pizza tem 8 cores categóricas validadas para
 * daltonismo e para visão normal; no escuro, são os mesmos 8 tons ajustados para o
 * fundo escuro. Com mais de 8 categorias, as menores se juntam em "Outros" (cinza),
 * para nenhuma cor repetir. Receitas e despesas usam o verde e o vermelho do extrato;
 * as despesas também têm linha tracejada e barras com hachura, para quem não
 * distingue as duas cores.
 */
export const CHART_COLORS = {
  light: {
    pie: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
    other: '#9e9e9e',
    income: '#2e7d32',
    expense: '#d32f2f'
  },
  dark: {
    pie: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
    other: '#8a94a6',
    income: '#4ADE80',
    expense: '#F87171'
  }
};

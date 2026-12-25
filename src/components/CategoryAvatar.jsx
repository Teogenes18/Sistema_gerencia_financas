import Box from '@mui/material/Box';
import CategoryIcon from '@mui/icons-material/Category';
import DirectionsCar from '@mui/icons-material/DirectionsCar';
import HomeIcon from '@mui/icons-material/Home';
import LocalHospital from '@mui/icons-material/LocalHospital';
import ReceiptLong from '@mui/icons-material/ReceiptLong';
import Restaurant from '@mui/icons-material/Restaurant';
import SportsEsports from '@mui/icons-material/SportsEsports';
import TrendingUp from '@mui/icons-material/TrendingUp';
import Work from '@mui/icons-material/Work';
import { simplify } from '../core/text';

// Ícones das 8 categorias padrão (pelo nome, sem acento nem maiúscula). As categorias
// próprias usam o ícone genérico.
const ICONS = {
  salario: Work,
  conta: ReceiptLong,
  alimentacao: Restaurant,
  saude: LocalHospital,
  transporte: DirectionsCar,
  lazer: SportsEsports,
  aluguel: HomeIcon,
  investimento: TrendingUp
};

export function categoryIcon(name) {
  return ICONS[simplify(name || '')] || CategoryIcon;
}

/** Ícone da categoria num quadrado colorido (decorativo: o nome da categoria vem escrito ao lado). */
export default function CategoryAvatar({ name, size = 42 }) {
  const Icon = categoryIcon(name);
  return (
    <Box
      aria-hidden="true"
      sx={(theme) => ({
        width: size,
        height: size,
        flex: 'none',
        borderRadius: '12px',
        bgcolor: theme.palette.app.accentSoft,
        color: theme.palette.app.accentInk,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      })}
    >
      <Icon sx={{ fontSize: Math.round(size * 0.5) }} />
    </Box>
  );
}

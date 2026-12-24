import { useRef, useState } from 'react';
import { Box, IconButton, ListItem, Menu, MenuItem, ListItemIcon, Typography } from '@mui/material';
import { AccessTime, CheckCircle, DeleteOutline, Edit as EditIcon, MoreVert } from '@mui/icons-material';
import { swipeDirection, swipeOffset, swipeOutcome } from './swipe';

/**
 * Uma transação no extrato do celular: uma linha compacta (descrição, data e categoria,
 * e o valor à direita).
 *
 * - Tocar na linha abre a edição.
 * - Deslizar a linha para a esquerda pede a exclusão (sempre com confirmação).
 * - O botão "⋮" faz o mesmo sem gestos: Editar, Efetuada/Pendente e Excluir.
 */
export default function TransactionRowMobile({ transaction, description, date, details, amountText, amountColor, divider, onEdit, onToggleStatus, onDelete }) {
  const [offset, setOffset] = useState(0);
  const [menuAnchor, setMenuAnchor] = useState(null);
  const gesture = useRef(null);
  const done = transaction.status === 1;

  const onPointerDown = (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    gesture.current = { x: event.clientX, y: event.clientY, direction: null, id: event.pointerId };
  };

  const onPointerMove = (event) => {
    const g = gesture.current;
    if (!g) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    if (!g.direction) {
      g.direction = swipeDirection(dx, dy);
      if (g.direction === 'horizontal') event.currentTarget.setPointerCapture?.(g.id);
    }
    if (g.direction === 'horizontal') setOffset(swipeOffset(dx));
  };

  const onPointerUp = (event) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    const outcome = swipeOutcome(event.clientX - g.x, event.clientY - g.y, g.direction);
    setOffset(0);
    if (outcome === 'delete') onDelete();
    else if (outcome === 'tap') onEdit();
  };

  const onPointerCancel = () => {
    gesture.current = null;
    setOffset(0);
  };

  const closeMenu = () => setMenuAnchor(null);

  return (
    <ListItem disableGutters disablePadding divider={divider} sx={{ position: 'relative', overflow: 'hidden' }}>
      {/* Atrás da linha: o aviso de exclusão, que aparece ao deslizar. */}
      <Box
        aria-hidden="true"
        sx={{
          position: 'absolute', inset: 0, bgcolor: 'error.main', color: 'error.contrastText',
          display: 'flex', alignItems: 'center', justifyContent: 'flex-end', pr: 2, gap: 1,
          opacity: offset < 0 ? 1 : 0
        }}
      >
        <DeleteOutline />
        <Typography variant="body2" fontWeight={600}>Excluir</Typography>
      </Box>

      <Box
        data-testid="linha-transacao"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        sx={{
          position: 'relative', width: '100%', display: 'flex', alignItems: 'center', gap: 1.5,
          py: 1.25, pl: 1, pr: 0.5, bgcolor: 'background.paper', cursor: 'pointer',
          // O navegador cuida da rolagem vertical; o deslize horizontal fica com a linha.
          touchAction: 'pan-y', userSelect: 'none',
          transform: `translateX(${offset}px)`,
          transition: gesture.current ? 'none' : 'transform 150ms ease-out'
        }}
      >
        <Box sx={{ display: 'flex' }} title={done ? 'Efetuada' : 'Pendente'}>
          {done ? <CheckCircle color="success" fontSize="small" /> : <AccessTime color="action" fontSize="small" />}
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          {/* Até duas linhas antes de cortar: nomes como "Mercado pela web" aparecem inteiros. */}
          <Typography variant="body1" sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'break-word' }}>
            {description}
          </Typography>
          <Typography variant="body2" color="text.secondary" noWrap>{`${date} · ${details}`}</Typography>
        </Box>
        <Typography variant="body1" component="p" sx={{ color: amountColor, fontWeight: 600, whiteSpace: 'nowrap' }}>
          {amountText}
        </Typography>
        <IconButton
          aria-label={`Ações de ${description}`}
          aria-haspopup="menu"
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            setMenuAnchor(event.currentTarget);
          }}
          sx={{ width: 48, height: 48 }}
        >
          <MoreVert />
        </IconButton>
      </Box>

      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={closeMenu}>
        <MenuItem onClick={() => { closeMenu(); onEdit(); }} sx={{ minHeight: 48 }}>
          <ListItemIcon><EditIcon fontSize="small" /></ListItemIcon>
          Editar
        </MenuItem>
        <MenuItem onClick={() => { closeMenu(); onToggleStatus(); }} sx={{ minHeight: 48 }}>
          <ListItemIcon>{done ? <AccessTime fontSize="small" /> : <CheckCircle fontSize="small" />}</ListItemIcon>
          {done ? 'Marcar como pendente' : 'Marcar como efetuada'}
        </MenuItem>
        <MenuItem onClick={() => { closeMenu(); onDelete(); }} sx={{ minHeight: 48, color: 'error.main' }}>
          <ListItemIcon><DeleteOutline fontSize="small" color="error" /></ListItemIcon>
          Excluir
        </MenuItem>
      </Menu>
    </ListItem>
  );
}

import { forwardRef, useState } from 'react';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import TextField from '@mui/material/TextField';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';

/**
 * Campo de senha com o botão de olho, que mostra ou esconde o que foi digitado.
 * Aceita as mesmas propriedades do TextField (inclusive o register do react-hook-form).
 * O botão tem nome para leitores de tela ("Mostrar senha"/"Esconder senha") e
 * aria-pressed, e não rouba o foco do campo ao ser clicado.
 */
const PasswordField = forwardRef(function PasswordField({ slotProps, ...props }, ref) {
  const [visible, setVisible] = useState(false);
  const label = visible ? 'Esconder senha' : 'Mostrar senha';

  return (
    <TextField
      {...props}
      ref={ref}
      type={visible ? 'text' : 'password'}
      slotProps={{
        ...slotProps,
        input: {
          ...slotProps?.input,
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                aria-label={label}
                title={label}
                aria-pressed={visible}
                edge="end"
                onClick={() => setVisible((v) => !v)}
                onMouseDown={(event) => event.preventDefault()}
                sx={{ width: 44, height: 44 }}
              >
                {visible ? <VisibilityOff /> : <Visibility />}
              </IconButton>
            </InputAdornment>
          )
        }
      }}
    />
  );
});

export default PasswordField;

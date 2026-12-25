import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// O Parcel não lê o campo "exports" dos pacotes e, por isso, `import { Button } from
// '@mui/material'` (ou de '@mui/icons-material') leva TODOS os componentes e os mais de 2 mil
// ícones para o app: o código das telas chegava a 9,5 MB. Importando cada um pelo próprio
// caminho, caiu para cerca de 2 MB.
const root = path.join(__dirname, '..', '..', 'src');
const files = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(js|jsx)$/.test(entry.name)) files.push(full);
  }
})(root);

describe('importações do MUI', () => {
  it.each(['@mui/material', '@mui/icons-material'])('nenhuma tela importa de "%s" direto (use o caminho de cada componente)', (pkg) => {
    const offenders = files.filter((file) => fs.readFileSync(file, 'utf8').includes(`from '${pkg}'`));
    expect(offenders.map((f) => path.relative(root, f))).toEqual([]);
  });
});

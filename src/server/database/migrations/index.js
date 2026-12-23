/**
 * Lista das migrações do banco, em ordem de aplicação.
 *
 * Como criar uma nova migração:
 * 1. Crie um arquivo com o próximo número, ex.: `0003-descricao-curta.js`, exportando
 *    `{ name: '0003-descricao-curta', up }`.
 * 2. Adicione-o ao final desta lista.
 * 3. Passe `{ transaction }` em TODAS as chamadas ao banco feitas dentro de `up`.
 * 4. Nunca altere uma migração que já foi publicada: crie uma nova.
 * 5. Atualize também o modelo em `src/server/models` e rode `npm test`
 *    (um teste compara os modelos com o resultado das migrações).
 *
 * A lista é explícita, sem busca por arquivos, para funcionar dentro do
 * pacote do instalador.
 */
module.exports = [
  require('./0001-esquema-inicial'),
  require('./0002-categorias-padrao'),
  require('./0003-valores-em-centavos'),
  require('./0004-usuarios-e-workspaces'),
  require('./0005-uuid-e-exclusao-logica'),
  require('./0006-categorias-por-workspace'),
  require('./0007-preparar-sincronizacao')
];

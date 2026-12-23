# Contrato do armazenamento ("store")

As regras do app (`src/core/rules`) não sabem onde os dados ficam. Elas recebem um
**armazenamento** com as operações abaixo. Cada plataforma tem o seu:

| Plataforma | Armazenamento |
|---|---|
| Desktop (Electron) | SQLite pelo Sequelize: `src/server/store/sequelizeStore.js` |
| Web | (Fase 2) |
| Celular | (Fase 2) |

Um armazenamento novo só está pronto quando passa no **teste de contrato**
(`tests/helpers/storeContract.js`). Veja como o desktop o usa em
`tests/server/sequelizeStore.test.js`.

## Regras gerais

- **Objetos simples.** Devolve objetos comuns (`{ id, name, ... }`), nunca objetos
  da biblioteca de banco de dados com métodos.
- **Quem cria escolhe o ID.** As regras mandam o `id` (UUID) em todo `insert`. O
  armazenamento não gera IDs: assim um aparelho sem internet cria registros que não
  colidem com os de outro.
- **Exclusão lógica.** Os registros excluídos (`deletedAt` preenchido) não aparecem
  em nenhuma leitura nem contagem, e não podem ser alterados.
- **Isolamento.** Toda leitura e alteração de bancos, transações e categorias
  próprias recebe o `workspaceId` e nunca toca em dados de outro workspace.
- **Sem ordem.** As listas podem vir em qualquer ordem: quem ordena são as regras,
  para que a mesma lista apareça igual em todas as plataformas.
- **Tudo ou nada.** As operações marcadas com ⚛ alteram várias coisas e precisam
  ser atômicas (uma transação no SQLite, uma função no Postgres).
- **Tipos.** Valores em centavos inteiros (`amountCents`, `balanceCents`), datas das
  transações como texto `AAAA-MM-DD`, `isActive` booleano, `createdAt` como `Date`
  ou texto ISO.

## Operações

### `users` (contas locais)
- `count()` → número de contas.
- `findByEmail(email)` → conta com o e-mail exatamente igual, ou `null`.
- `findByEmailIgnoringCase(email)` → conta cujo e-mail em minúsculas é igual (recebe
  o e-mail já em minúsculas), ou `null`.
- `findPersonalWorkspaceId(userId)` → o primeiro workspace de que a pessoa é dona, ou `null`.
- ⚛ `createWithWorkspace({ user, workspace })` → cria a conta
  (`{ id, fullName, email, passwordHash }`), o workspace (`{ id, name }`) e a ligação
  de dona (`owner`).

### `categories`
As categorias padrão não têm dono (`workspaceId` `null`) e são visíveis para todos.
- `listVisible(workspaceId)` → padrão + as do workspace (`{ id, legacyId, name, workspaceId }`).
- `listOwn(workspaceId)` → só as do workspace.
- `listDefaults()` → só as padrão.
- `findVisible(workspaceId, id)` → a categoria, se for padrão ou do workspace, ou `null`.
- `insert(row)` → a categoria criada.
- `update(workspaceId, id, changes)` → a categoria do workspace como ficou, ou `null`.
- ⚛ `remove(workspaceId, id, { transactionsTo })` → exclui a categoria do workspace.
  Com `transactionsTo`, antes move as transações dela para essa categoria.

### `banks`
- `list(workspaceId)` e `find(workspaceId, id)` (`{ id, name, balanceCents, isActive, ... }`).
- `insert(row)` → o banco criado.
- `update(workspaceId, id, changes)` → o banco como ficou, ou `null`.
- ⚛ `remove(workspaceId, id, { transactionsTo })` → exclui o banco. Com
  `transactionsTo` (outro banco, ou `null` para "sem banco"), antes muda as
  transações dele.

### `transactions`
- `list(workspaceId, range?)` → todas as do workspace; com `{ from, to }`, só as
  dessas datas (inclusive).
- `count(workspaceId, { bankId?, categoryId? })`.
- `insert(row)` → a transação criada, com `createdAt`.
- ⚛ `insertMany(rows)` → grava todas ou nenhuma.
- `update(workspaceId, id, changes)` → quantas foram alteradas (0 ou 1).
- `remove(workspaceId, id)` → quantas foram excluídas (0 ou 1).

### `workspaces`
- `counts(workspaceId)` → `{ categories, banks, transactions }` (categorias próprias).
- `safetyCopy(prefix)` → guarda uma cópia de segurança antes de restaurar um
  backup e devolve onde ficou, ou `null` se a plataforma não fizer cópia.
- ⚛ `replaceData(workspaceId, { categories, banks, transactions })` → troca os dados
  próprios do workspace pelos recebidos.

### `schemaName()`
Versão do esquema de dados, gravada nos arquivos de backup.

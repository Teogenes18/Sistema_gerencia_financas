# Banco na nuvem (Supabase)

A nuvem guarda uma cópia dos dados de cada workspace para **sincronizar os aparelhos**
(desktop, celular e web). Cada aparelho continua com o próprio banco e funciona sem
internet: a nuvem só recebe e repassa as alterações.

- Esquema, regras de acesso e API: [`migrations/`](./migrations), em SQL puro
  (PostgreSQL 15 ou mais recente).
- Testes: [`tests/cloud/`](../tests/cloud), rodados pelo `npm test` num PostgreSQL embutido
  ([PGlite](https://pglite.dev)), **sem precisar de conta no Supabase**.
- O projeto no Supabase só é criado na etapa 2.5 (sincronização no desktop).

## Tabelas

| Tabela | O que guarda |
|---|---|
| `workspaces` | os espaços financeiros (mesmo ID do aparelho) |
| `workspace_members` | quem é membro de cada workspace: `owner`, `editor` ou `viewer` |
| `categories` | as 8 categorias padrão (sem workspace, iguais em todos os aparelhos) e as próprias |
| `banks` | bancos |
| `transactions` | transações |

Os nomes das colunas são os mesmos dos aparelhos, em `snake_case` (`balanceCents` →
`balance_cents`). Um teste confere que a nuvem tem todos os campos que os aparelhos
sincronizam.

Em `categories`, `banks` e `transactions`, toda gravação recebe automaticamente:

- `version`: sobe a cada gravação do registro (1 na criação);
- `server_seq`: número de ordem global, crescente; é o cursor de recebimento;
- `updated_by`: a conta que gravou.

`created_at`, `updated_at` e `deleted_at` vêm do aparelho: são os horários em que a
pessoa fez a alteração. Um `updated_at` mais de 5 minutos no futuro vira o horário do
servidor, para um relógio adiantado não ganhar todos os conflitos.

## Regras de acesso

- Toda tabela tem **Row Level Security**. Um teste reprova se alguma tabela nova ficar sem.
- Cada pessoa só lê os workspaces de que é membro (e as categorias padrão).
- `owner` e `editor` alteram; `viewer` só lê.
- **Nada é apagado de verdade.** Ninguém tem permissão de `DELETE`: excluir preenche
  `deleted_at`, e um registro excluído não volta.
- Um registro não muda de workspace. Uma transação só usa categoria padrão ou do próprio
  workspace, e banco do próprio workspace.
- Visitantes sem login (`anon`) não leem nada nem chamam a API.

## API da sincronização

Chamadas pelos aparelhos com `supabase.rpc(...)`:

### `create_workspace(p_id, p_name)`
Cria o workspace na nuvem com o mesmo ID do aparelho, com a pessoa conectada como dona.
Chamar de novo é inofensivo. O ID de um workspace de outra conta é recusado.

### `sync_push(p_workspace, p_changes)`
Envia até 500 alterações:

```json
{ "table": "banks", "id": "<uuid>", "base_version": 3,
  "created_at": "...", "updated_at": "...", "deleted_at": null,
  "data": { "name": "Nubank", "balance_cents": 10000, "is_active": true } }
```

`base_version` é a versão de que o aparelho partiu (0 = nunca enviado). Para cada
alteração, a resposta diz o que aconteceu:

| status | O que fazer no aparelho |
|---|---|
| `accepted` | marcar como enviado, com a `version` nova |
| `rejected` | aplicar o `row` que veio (o registro como está na nuvem) |
| `forbidden` | o registro é de outro workspace ou não pode ser alterado |
| `invalid` | os dados não passaram nas regras (`message` diz por quê) |

Uma alteração inválida não impede as outras. Categorias são gravadas antes dos bancos, e
bancos antes das transações: uma transação pode usar uma categoria criada no mesmo lote.

**Regras de conflito**, na ordem:

1. registro novo: entra;
2. registro já excluído na nuvem: recusado (**a exclusão vence**);
3. exclusão: entra sempre;
4. o aparelho partiu da versão atual: entra;
5. versão desatualizada: vence a alteração mais recente (`updated_at`); no empate, fica a
   da nuvem.

Reenviar um lote cuja resposta se perdeu é seguro: as alterações voltam como `rejected`,
com o registro igual ao que o aparelho já tem.

### `sync_pull(p_workspace, p_since, p_limit)`
Devolve o que mudou depois do número `p_since`, em ordem, inclusive as exclusões:
`{ changes: [{ table, row }], cursor, has_more }`. Guarde o `cursor` e chame de novo a
partir dele enquanto `has_more` for `true` (até 1000 por vez).

**Por que nada se perde:** as gravações de um mesmo workspace pegam o número de ordem uma
de cada vez (uma trava que dura até o fim da transação). Assim, um número menor nunca
aparece depois de um maior já entregue. Os testes rodam numa conexão só e não exercitam
gravações simultâneas: essa garantia vem do desenho da trava, não de um teste.

## Como o aparelho sincroniza

O motor fica em [`src/core/sync/engine.js`](../src/core/sync/engine.js) e vale para
qualquer aparelho (desktop, celular, web). A cada sincronização:

1. garante que o workspace existe na nuvem (`create_workspace`);
2. **envia** as pendências em lotes. Aceitas: marcadas como enviadas. Recusadas: o
   aparelho fica com a versão da nuvem, a menos que a pessoa tenha mexido no registro
   durante o envio (aí a alteração nova vai no próximo envio). `forbidden` e
   `invalid` continuam pendentes e voltam no relatório (`failed`);
3. **recebe** todas as páginas desde o cursor e grava na ordem categorias → bancos →
   transações. Um registro com alteração local ainda não enviada nunca é sobrescrito.
   O cursor só é guardado no fim: se algo falhar no meio, a próxima sincronização
   recebe tudo de novo (gravar duas vezes não muda nada).

**"Reenviar tudo para a nuvem"** (`resendAll`) marca todos os dados do aparelho para
envio e recebe tudo desde o começo. Recupera a nuvem se ela tiver perdido dados; com
a nuvem intacta, nada muda.

**Situações entre aparelhos** (cobertas por `tests/sync/`):

| Situação | Resultado |
|---|---|
| A mesma transação alterada em dois aparelhos | vale a alteração feita por último |
| Excluída num aparelho, editada no outro | fica excluída nos dois |
| Categoria excluída num aparelho enquanto o outro lançava nela | a transação fica, "Sem categoria" |
| Banco excluído num aparelho enquanto o outro lançava nele | a transação fica, sem banco |
| A mesma categoria criada nos dois sem internet | fica duplicada (os lançamentos dos dois são preservados) |
| Quem só lê (`viewer`) altera algo no aparelho | a nuvem recusa e nada sobe; a tela do viewer não deve permitir alterações (plano Família) |

O teste de convergência (`tests/sync/convergence.test.js`) faz três aparelhos
executarem centenas de operações aleatórias, com sementes fixas, e confere que no fim
todos mostram exatamente a mesma coisa que a nuvem.

## Como testar

```bash
npm test                  # tudo, inclusive a nuvem
npm test -- tests/cloud   # só a nuvem
```

[`tests/cloud/supabase-stub.sql`](../tests/cloud/supabase-stub.sql) cria o que o
Supabase já traz pronto (papéis `anon` e `authenticated`, `auth.users`, `auth.uid()` e a
permissão total que ele dá às tabelas novas), para as migrações rodarem como rodariam lá.

## Mudanças no esquema

Crie um arquivo novo em `migrations/` com data e hora no nome
(`AAAAMMDDHHMMSS_descricao.sql`, o formato do Supabase CLI). **Nunca altere uma migração
já aplicada no Supabase.** Se mudar campos sincronizados, mude também os aparelhos (uma
migração em `src/server/database/migrations`) e rode `npm test`.

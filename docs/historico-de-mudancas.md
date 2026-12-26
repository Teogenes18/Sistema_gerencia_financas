# Histórico de mudanças

Tudo o que mudou no projeto, na ordem em que aconteceu (a mais recente no fim), com o que
cada mudança exige de quem já tinha o projeto instalado e as notas para quem desenvolve.
Os itens 1 a 19 são da Fase 1 (o app do computador) e os itens 20 a 31, da Fase 2
(nuvem, versão web, app Android e visual novo).

O resumo do que fazer depois de baixar as alterações fica no
[README](../readme.md).

> Os itens são um registro: o que estava certo quando cada um foi escrito. Por exemplo, o
> item 10 diz que a versão web "ainda não existe", e ela chegou no item 25. Para saber
> como as coisas estão hoje, veja a [arquitetura](./arquitetura.md).

1. **Node.js 22.12 ou mais recente é obrigatório.** Versões anteriores não executam os testes. Verifique com `node -v` e, se necessário, instale a versão LTS em [nodejs.org](https://nodejs.org).
2. **Reinstale as dependências** depois de baixar as alterações (`git pull`). Pacotes não utilizados foram removidos e o Vitest foi adicionado:
   ```bash
   npm install
   ```
3. **Rode os testes antes de enviar alterações:**
   ```bash
   npm test
   ```
   Todos os testes devem passar: o número atual está em [Testes](../readme.md#-testes).

   Use sempre `npm test` (ou `npm run test:watch`), e **não** `npx vitest`. No Windows, chamar o Vitest direto a partir de um terminal em `d:\...` (letra do disco minúscula, como pode acontecer no terminal do VS Code) faz todos os testes falharem com `Vitest failed to find the runner`. O `npm test` já corrige isso.

   Para testar a interface (abre o app e clica nos botões sozinho, com dados temporários):
   ```bash
   npm run test:e2e
   ```
4. **O banco de dados mudou de lugar.** Ele não fica mais na pasta do projeto, e sim na pasta de dados do usuário:
   ```
   %APPDATA%\gerencia-financas\data\finance.sqlite
   ```
   (Para abrir a pasta, cole `%APPDATA%\gerencia-financas\data` na barra de endereços do Explorador de Arquivos.)

   **Seus dados não se perdem:** na primeira vez que o app abrir, um `finance.sqlite` que esteja na raiz do projeto é **copiado automaticamente** para o novo local. O arquivo antigo não é apagado nem alterado; depois de conferir que seus dados aparecem no app, você pode excluí-lo. Se já existir um banco no novo local, ele nunca é sobrescrito.
5. **A estrutura do banco agora é atualizada por migrações.** Na primeira vez que o app abrir, ele registra o banco atual no novo sistema e **faz um backup automático antes**, em `%APPDATA%\gerencia-financas\data\backups`. Nenhum dado é apagado.

   **Para quem desenvolve:** acrescentar ou mudar um campo em `src/server/models` **não altera mais o banco sozinho**. É preciso criar uma migração. Veja [Alterando o banco de dados](../readme.md#-alterando-o-banco-de-dados).
6. **Valores em dinheiro agora ficam em centavos no banco.** Na primeira abertura, os valores existentes são convertidos automaticamente (com backup antes). Nada muda na tela.

   **Para quem desenvolve:** as colunas passaram a ser `transactions.amountCents` e `banks.balanceCents` (inteiros; R$ 45,90 = `4590`). As telas continuam enviando e recebendo **reais** (`amount`, `balance`); a conversão é feita só nas regras ([`src/core/rules/`](../src/core/rules)), com `toCents` e `fromCents` de [`src/server/money.js`](../src/server/money.js). Nunca grave reais direto nessas colunas.
7. **Cada usuário agora tem seus próprios bancos.** Antes, todos os usuários do computador viam todos os bancos. Na primeira abertura, os bancos existentes passam a pertencer ao usuário (com backup antes); se houver mais de um usuário, cada um fica com uma cópia dos bancos que via, apontando para as próprias transações. Os e-mails passam a ser gravados em minúsculas, e o login aceita o e-mail com maiúsculas ou minúsculas.

   **Para quem desenvolve:**
   - Usuários são identificados por um **UUID** (`users.id`), não mais pelo e-mail. Bancos e transações pertencem a um **workspace** (`workspaceId`); a transação também guarda o autor (`userId`). Hoje cada usuário tem um workspace pessoal; é a base do futuro plano Família.
   - **A sessão fica no processo principal** ([`src/server/session.js`](../src/server/session.js)): é registrada no login e apagada no "Sair". Todo controller de bancos, transações e importação recebe a sessão como **primeiro parâmetro** e filtra pelo workspace dela.
   - **As telas não enviam o usuário** (o antigo `userEmail` saiu de telas, serviços e preload), e o processo principal ignora qualquer identificador de usuário que chegue nos argumentos. Não confie em dados de identidade vindos das telas.
8. **Bancos, transações e categorias agora são identificados por UUID, e excluir passa a marcar em vez de apagar.** Na primeira abertura, os registros existentes ganham novos identificadores (com backup antes), mantendo todos os vínculos. Nada muda na tela. Arquivos CSV com as categorias numeradas de 1 a 8 continuam sendo importados normalmente.

   **Para quem desenvolve:**
   - **IDs são texto (UUID), não números.** Nas telas, nunca use `parseInt`/`Number` em IDs nem compare com `Number(x.id)`; compare os textos diretamente.
   - As 8 categorias padrão têm **UUIDs fixos**, iguais em todos os aparelhos ([migração 0005](../src/server/database/migrations/0005-uuid-e-exclusao-logica.js)). O número antigo fica em `categories.legacyId` e é aceito na importação.
   - **Exclusão lógica:** `destroy()` em bancos, transações e categorias preenche `deletedAt` em vez de apagar a linha, e as consultas normais já ignoram os registros excluídos. Para apagar de verdade (ex.: exclusão de conta), use `destroy({ force: true })`.
   - A lista de transações desempata as do mesmo dia por `createdAt` (a lançada por último vem primeiro).
9. **O back-end agora valida as transações.** Tipo, valor, data, descrição e categoria são conferidos antes de gravar; uma transação inválida é recusada com o motivo, que aparece na tela. Saldos e gráficos passaram a ser somados em centavos (sem diferença visível na tela).

   **Para quem desenvolve:** existe um **core compartilhado** em [`src/core/`](../src/core), com as regras de negócio em JavaScript puro, usado pelo back-end e pelas telas (e, no futuro, pelas versões web e mobile):
   - [`validation.js`](../src/core/validation.js): `validateTransaction` e `isValidDate`. **O back-end é quem decide**; a validação dos formulários é só conforto para quem digita.
   - [`balance.js`](../src/core/balance.js): saldo de cada banco e saldo total.
   - [`reports.js`](../src/core/reports.js): dados dos gráficos (despesas por categoria, totais diários e acumulados).
   - [`money.js`](../src/core/money.js): `toCents`/`fromCents` (`src/server/money.js` continua funcionando).
   - **Regra:** nada em `src/core/` pode depender de Node (`fs`, `path`...), do Electron, do Sequelize ou do navegador. Some dinheiro sempre em centavos, convertendo para reais só no fim.
10. **Aberto fora do aplicativo (no navegador), o app agora explica o que fazer.** Antes a tela ficava em branco. A versão para navegador ainda não existe; ela vem com o servidor, numa fase seguinte. Para usar ou desenvolver, abra sempre pelo aplicativo: `npm start` ou `npm run dev`.

   **Para quem desenvolve:** as telas falam com o back-end **somente pelos serviços** de [`src/services/`](../src/services) (`userService`, `bankService`, `categoryService`, `transactionService`). **Não use `window.api` nas telas**; um teste acusa se isso acontecer. O caminho é: serviço → repositório da plataforma ([`src/platform/`](../src/platform)) → ponte com o Electron ([`src/api/index.js`](../src/api/index.js)) → [`preload.js`](../preload.js) → processo principal. O antigo "modo de teste" com `localStorage` foi removido: ele nunca chegava a rodar (entrava em recursão infinita) e não seguia as regras do back-end.
11. **A exportação do extrato foi corrigida.** O PDF agora respeita o período escolhido e traz **todas** as transações, em quantas páginas forem precisas. Antes, só cabia o que coubesse na primeira página, e o período era ignorado. O período passou a valer também para o CSV (o padrão é do dia 1º do mês até hoje; o botão **"Todo o período"** vai da transação mais antiga à mais recente), e os filtros da tela (banco, categoria e status) valem para os dois formatos. O PDF mostra ainda o período, os filtros e os totais (receitas, despesas e resultado, só com as transações efetuadas).

   **O CSV mudou de formato** para abrir direto no Excel e no LibreOffice em português: separador `;`, valores com vírgula decimal (`1234,56`) e datas DD/MM/AAAA. Aspas no texto não quebram mais as colunas, e textos que começam com `=`, `+`, `-` ou `@` ganham um apóstrofo na frente, para a planilha não executá-los como fórmula. Esse CSV pode ser importado de volta no app (item 12).

   **Para quem desenvolve:** as regras do extrato estão em [`src/core/statement.js`](../src/core/statement.js) (período, ordem, totais e CSV), e a montagem dos arquivos em [`src/export/statementExport.js`](../src/export/statementExport.js). No `jspdf-autotable` 5, use `autoTable(doc, {...})`: só importar o pacote não cria mais `doc.autoTable`.
12. **A importação de CSV agora entende o formato brasileiro e não duplica transações.**
   - **Valores** como `1.234,56`, `R$ 1.234,56`, `1234.56`, `-50,00` e `(50,00)`. Antes, `1.234,56` era gravado como R$ 1,23, sem aviso. Valores ambíguos, como `10,555`, são recusados em vez de adivinhados.
   - **Datas** DD/MM/AAAA (também com `-` ou `.`, e ano com 2 dígitos), além de AAAA-MM-DD.
   - **Sem coluna de tipo**, valor negativo é despesa. Valor positivo sem tipo fica para a pessoa escolher na conciliação: em extratos de cartão, positivo é compra.
   - **Categoria pelo nome**, sem diferenciar acentos nem maiúsculas, além do número antigo e do UUID. A coluna de status (Efetuada ou Pendente) também é lida.
   - **Arquivos do Excel** em português (Windows-1252) mantêm os acentos. O CSV exportado pelo próprio app é importado de volta sem perdas.
   - **Repetidas:** transações que já existem, com a mesma data, valor, tipo, banco e descrição, são mostradas antes de importar e ignoradas, a menos que a pessoa marque "Importar mesmo assim". Importar o mesmo extrato duas vezes não duplica nada.
   - **Tudo ou nada:** se alguma linha tiver problema, nada é gravado e a mensagem lista as linhas. Antes, metade do arquivo podia ficar gravada. Linhas com valor ou data ilegíveis aparecem logo na primeira etapa, com o número da linha.

   **Para quem desenvolve:** as regras estão em [`src/core/importing.js`](../src/core/importing.js), usadas pela tela (pré-visualização e conciliação) e pelo back-end (que decide). O novo canal `checkImportDuplicates` aponta as linhas repetidas, e `importTransactions` recebe `{ importDuplicates }`. Há um limite de 10000 linhas por arquivo.
13. **A edição de transações ficou completa.** Na janela "Editar Transação" agora dá para mudar o **tipo** (receita ou despesa) e o **status** (efetuada ou pendente), e para **tirar o banco** da transação, com a opção "Nenhum (sem banco)". Antes, escolher nenhum banco era ignorado sem aviso. Um banco inativo continua aparecendo na edição da transação que já está nele.

   **Para quem desenvolve:** `updateTransaction` altera **cada campo enviado** (diferente de `undefined`): `bankId: null` ou `''` tira o banco, e um campo obrigatório enviado vazio é recusado em vez de ignorado. Só os campos de uma lista fixa podem ser alterados (tipo, valor, data, descrição, categoria, banco e status); `workspaceId`, `userId` e `id` são ignorados. Categoria inexistente passa a ser recusada com "Categoria não encontrada." na criação e na edição, em vez de estourar como erro de chave estrangeira. O status também é validado quando é alterado sozinho.
14. **Categorias próprias, edição e exclusão de bancos, e busca no extrato.** Na primeira abertura, o banco de dados é atualizado (com backup antes); nada muda nos dados existentes.
   - **Categorias:** o botão "Categorias" abre a tela para criar, renomear e excluir categorias próprias. As 8 padrão continuam iguais para todos e não podem ser alteradas. Nomes não se repetem na mesma conta (sem diferenciar acentos nem maiúsculas). Para excluir uma categoria em uso, escolhe-se para qual categoria as transações vão.
   - **Bancos:** em "Meus Bancos", cada banco ganhou os botões de **editar** (nome e saldo inicial) e **excluir**. Se o banco tiver transações, escolhe-se se elas vão para outro banco ou ficam sem banco. Nomes de banco também não se repetem.
   - **Extrato:** campo de **busca** (descrição, categoria ou banco, sem diferenciar acentos) e filtro por **período** na janela "Filtrar". O contador mostra quantas transações aparecem ("3 de 12 item(s)"), e a busca e os filtros também valem para a exportação.

   **Para quem desenvolve:** a [migração 0006](../src/server/database/migrations/0006-categorias-por-workspace.js) acrescenta `categories.workspaceId` (`NULL` = categoria padrão). `listCategories` agora exige a sessão e devolve `isDefault`. Transações e importação só aceitam categorias padrão ou do próprio workspace. Exclusões que movem transações (`deleteCategory` com `replacementId`; `deleteBank` com `{ transactions: 'move', targetBankId }` ou `{ transactions: 'unlink' }`) acontecem numa única transação do banco de dados. O filtro do extrato está em `filterTransactions` ([`src/core/statement.js`](../src/core/statement.js)).
15. **Backup e restauração pela tela.** O botão "Backup", ao lado de "Sair", abre a tela para:
   - **Fazer backup:** salva num arquivo `.json` as transações, os bancos e as categorias próprias de quem está conectado. A senha não vai no arquivo. Os dados de outras pessoas do mesmo computador também não.
   - **Restaurar backup:** mostra o que o arquivo contém e o que a conta tem hoje, e pede confirmação. Então **substitui** os dados da conta pelos do backup, tudo ou nada. Antes, guarda automaticamente uma cópia completa do banco em `%APPDATA%\gerencia-financas\data\backups` (`finance-antes-restaurar-*.sqlite`, as 5 mais recentes). Um arquivo inválido ou alterado é recusado sem mudar nada.
   - O arquivo de backup **não é criptografado**: guarde-o num lugar seguro.

   **Para quem desenvolve:** as regras estão em [`src/core/rules/backup.js`](../src/core/rules/backup.js) (formato `gerenciador-financas-backup`, versão 1, valores em centavos), e a leitura e gravação do arquivo em [`src/server/backupFile.js`](../src/server/backupFile.js). As janelas de escolha de arquivo são abertas pelo processo principal (`createBackup`, `chooseBackupToRestore`, `restoreBackup(token)`): as telas nunca informam caminhos. Na restauração, os registros ganham identificadores novos, mantendo os vínculos, para que o backup de uma conta possa ser restaurado em outra sem colisão.
16. **Os dados agora ficam criptografados no computador.** ⚠️ **Rode `npm install` de novo depois de baixar esta versão:** a biblioteca do banco de dados mudou (do `sqlite3` para o `better-sqlite3-multiple-ciphers`), e o `electron-rebuild` saiu do projeto. A instalação ficou mais simples: **não é preciso Visual Studio, Python nem recompilar nada**, porque a biblioteca já traz o binário pronto para Windows, macOS e Linux.
   - Na primeira abertura, o banco existente é **criptografado automaticamente**. Antes, o app guarda uma cópia (`backups/finance-antes-criptografia-*.sqlite`) e, depois, confere que nada se perdeu. As cópias de segurança antigas da pasta `backups` também são criptografadas.
   - A chave é gerada pelo app e fica em `%APPDATA%\gerencia-financas\data\chave.bin`, **protegida pela conta do Windows** (não há senha nova para lembrar). Sem ela, o arquivo do banco não abre. Ela protege os dados se o computador for perdido ou o arquivo for copiado; não protege contra um programa malicioso rodando na mesma conta do Windows.
   - ⚠️ **Se a conta do Windows for recriada ou o computador for trocado, a chave não vem junto**, e o banco antigo não abre mais. Para não perder nada, **faça backups pela tela "Backup"** (item 15): eles podem ser restaurados em qualquer computador. Veja a [solução de problemas](../install.md#os-dados-não-abrem-não-foi-possível-abrir-os-dados-protegidos).
   - Quem desenvolve e ainda tem o `finance.sqlite` antigo na raiz do projeto (item 4): ele continua **sem criptografia**. Depois de conferir que os dados aparecem no app, apague-o.

   **Para quem desenvolve:** o Sequelize usa o driver [`src/server/database/sqliteDriver.js`](../src/server/database/sqliteDriver.js), que imita a interface do `sqlite3` por cima do `better-sqlite3-multiple-ciphers` (`dialectModule`). A chave é criada e lida por [`encryptionKey.js`](../src/server/database/encryptionKey.js) com o `safeStorage` do Electron, e a migração dos bancos antigos fica em [`encryption.js`](../src/server/database/encryption.js). Para abrir um banco do app fora dele, use o mesmo driver e `PRAGMA key` com a chave; ferramentas comuns de SQLite não abrem o arquivo. O comando `node-gyp` de [`scripts/node-gyp-prebuilt`](../scripts/node-gyp-prebuilt/index.js), com o `.npmrc`, contorna um bug do npm ([npm/cli#9837](https://github.com/npm/cli/issues/9837)) que, sem ele, tentaria compilar a biblioteca e faria o `npm install` falhar no Windows.
17. **O aplicativo ficou mais protegido (Electron).** Nada muda no uso. No app compilado (`npm start`):
   - as telas rodam isoladas do sistema (*sandbox*) e não conseguem navegar para outros endereços nem abrir janelas novas;
   - uma política de segurança de conteúdo (CSP) impede rodar código injetado;
   - nenhuma permissão do navegador é concedida (câmera, microfone, notificações...);
   - só as telas do app falam com o processo principal;
   - abrir o app de novo com ele já aberto só traz a janela existente para a frente.

   **Para quem desenvolve:**
   - No app compilado, **as ferramentas de desenvolvimento (DevTools) e o menu padrão ficam desligados**. Para depurar, use `npm run dev`, que continua com DevTools e recarga automática.
   - A CSP é gravada no `dist/index.html` ao final do `npm run build` por [`scripts/csp.mjs`](../scripts/csp.mjs), com o hash do único script embutido que o Parcel gera. Não acrescente scripts embutidos, `eval` nem endereços externos às telas: eles serão bloqueados (e aparecem como erro no console). Estilos embutidos continuam permitidos, porque o MUI depende deles.
   - As proteções estão em [`src/desktop/security.js`](../src/desktop/security.js). Todo canal novo de IPC deve ser registrado com `handle(...)` no `main.js`, e não com `ipcMain.handle`: é o que confere a origem do pedido. Um teste acusa se isso não for seguido.
18. **O app agora tem instalador para Windows e atualização automática.** ⚠️ **Rode `npm install` de novo**: entrou o `electron-updater`, e as bibliotecas das telas passaram para `devDependencies` (elas vão compiladas no `dist`). Veja [Gerando o instalador](../readme.md#-gerando-o-instalador-e-publicando-uma-versão).
   - `npm run dist` gera `release/Gerenciador-de-Financas-Setup-<versão>.exe`. O instalador **não é assinado** por enquanto (decisão de 2026-12-23): o Windows mostra o aviso do SmartScreen ("Mais informações" → "Executar assim mesmo").
   - O app instalado procura versões novas nos **Releases do GitHub**, baixa em segundo plano, confere o SHA-512 e pergunta se quer reiniciar. Em desenvolvimento e nos testes, não procura.
   - Os dados ficam em `%APPDATA%\gerencia-financas` e **não são apagados** ao desinstalar ou atualizar.
   - `npm run build` agora **apaga a pasta `dist`** antes de compilar (antes ela acumulava os arquivos de todos os builds) e não gera mais mapas de código (`.map`).

   **Para quem desenvolve:**
   - **Não mude** o `appId` do [`electron-builder.yml`](../electron-builder.yml) nem a pasta `USER_DATA_FOLDER` do `main.js`: o primeiro identifica o app para o Windows e para a atualização; a segunda guarda a proteção da chave do banco (com outro nome, os dados não abrem mais).
   - Só o que o processo principal usa fica em `dependencies` (`sequelize`, `bcryptjs`, `better-sqlite3-multiple-ciphers`, `electron-updater`). Biblioteca nova das **telas** vai em `devDependencies`; um teste confere.
   - O **electron-builder não fica instalado no projeto**: `npm run dist` e `npm run release` o executam pelo `npx`, com versão fixa (`electron-builder@26.18.1`), baixada na primeira vez. Motivo: ele traz o pacote `node-gyp` de verdade, cujo comando toma o lugar do `scripts/node-gyp-prebuilt` e faria o `npm install` voltar a falhar no Windows (item 16). Para atualizar a versão, troque-a nos dois scripts. Um teste acusa se o `node-gyp` de `node_modules/.bin` deixar de ser o do projeto.
19. **Acessibilidade e ajustes nos gráficos.** Nada muda no uso.
   - **Acessibilidade:** botões e interruptores com nomes para leitores de tela (ex.: "Excluir Mercado"), campos de seleção com rótulo, títulos em ordem (`h1`, `h2`...), área principal (`<main>`), links sublinhados e **contraste** suficiente (as cores "info", "warning" e o azul principal do tema ficaram um pouco mais escuros, e os bancos inativos usam cinza escuro em vez de transparência). O teste de interface roda o [axe-core](https://github.com/dequelabs/axe-core) em cada tela e **reprova** se encontrar problema grave.
   - **PDF dos gráficos:** o período saía com **um dia a menos** (`new Date('2026-12-01')` é meia-noite em UTC, que no Brasil ainda é 30/11). Corrigido.
   - **Gráfico de pizza:** as cores se **repetiam** (categorias diferentes com a mesma cor). Agora usa uma paleta de 8 cores validada para daltonismo; com mais de 8 categorias, as menores se juntam em **Outros**. A cor segue a categoria, e não o tamanho da fatia.
   - **Receitas e despesas** (verde e vermelho, como no extrato): as despesas também têm **linha tracejada** e **barras com hachura**, para quem não distingue as duas cores.
   - O [Manual de Uso](../usage.md) foi reescrito com todas as funções atuais.

   **Para quem desenvolve:** botão só com ícone precisa de `aria-label`; interruptor (`Switch`) precisa de nome em `slotProps.input` **junto com `role: 'switch'`** (sem ele, o MUI troca o papel do campo); use `component="h1"`/`"h2"` nos títulos e `component="p"` em textos que só parecem título. Não use `<Divider>` dentro de `<List>`: use a opção `divider` do `ListItem`.
20. **As regras do app saíram do Sequelize** (início da Fase 2: web e celular). Nada muda no uso nem na instalação.

   **Para quem desenvolve:**
   - As regras de bancos, categorias, transações, importação, contas e backup ficam em [`src/core/rules/`](../src/core/rules), e não mais nos controllers. Elas não sabem onde os dados ficam: recebem um **armazenamento** ("store") com operações simples.
   - No desktop, o armazenamento é o SQLite pelo Sequelize: [`src/server/store/sequelizeStore.js`](../src/server/store/sequelizeStore.js). Os arquivos de `src/server/controllers/` só ligam as regras a ele, com os mesmos nomes de antes: o `main.js` e as telas não mudaram.
   - A web e o celular vão usar as mesmas regras com o seu armazenamento. O que um armazenamento precisa fazer está em [`src/core/rules/STORE.md`](../src/core/rules/STORE.md), e o **teste de contrato** ([`tests/helpers/storeContract.js`](../tests/helpers/storeContract.js)) confere.
   - **Regra nova ou mudança de regra:** mexa em `src/core/rules/`, não no armazenamento. Consulta nova ao banco de dados: acrescente a operação no armazenamento, no `STORE.md` e no teste de contrato.
   - Os IDs (UUID) são criados pelas regras (`src/core/ids.js`), não pelo banco de dados: um aparelho sem internet cria registros que não colidem com os de outro.
   - Um teste confere que nada em `src/core/` importa arquivos de fora dele.
21. **O banco local ficou pronto para sincronizar** (etapa 2.2). Nada muda no uso. Na primeira vez que o app abrir, o banco recebe a migração 0007, **com backup automático antes**.

   **Para quem desenvolve:**
   - Categorias próprias, bancos e transações ganharam `version` (versão confirmada pela nuvem), `localRevision` (sobe a cada alteração neste aparelho) e `syncedRevision` (última alteração já enviada). Um registro está **pendente de envio** quando `localRevision > syncedRevision`.
   - Quem sobe o `localRevision` é um **gatilho do SQLite** (`*_alteracao_local`, na [migração 0007](../src/server/database/migrations/0007-preparar-sincronizacao.js)): nenhuma alteração escapa, venha do Sequelize ou de SQL direto. Uma gravação que muda `version` ou `syncedRevision` é tratada como vinda da sincronização e não conta como alteração local.
   - **Não apague registros de verdade** (`force: true`, `DELETE`): a exclusão precisa virar pendência (`deletedAt`) para chegar aos outros aparelhos. Por isso a restauração de backup passou a excluir logicamente os dados antigos.
   - O armazenamento ganhou `sync.listPending`, `sync.markSynced` e o cursor (`sync.getCursor`/`setCursor`, tabela `sync_state`), descritos em [`STORE.md`](../src/core/rules/STORE.md) e conferidos pelo teste de contrato. As leituras normais não mostram essas colunas.
   - Dados que já existiam ficam pendentes (vão para a nuvem na primeira sincronização), menos os já excluídos e as 8 categorias padrão.
22. **O banco na nuvem está pronto e testado** (etapa 2.3). Nada muda no app ainda: ele só passa a usar a nuvem na etapa 2.5. **Não é preciso conta no Supabase** para desenvolver nem para rodar os testes.

   **Para quem desenvolve:**
   - O esquema, as regras de acesso e a API da sincronização (`create_workspace`, `sync_push`, `sync_pull`) estão em [`supabase/migrations/`](../supabase/migrations), explicados em [`supabase/README.md`](../supabase/README.md).
   - Os testes da nuvem ([`tests/cloud/`](../tests/cloud)) rodam no `npm test` num PostgreSQL embutido (PGlite, instalado pelo `npm install`).
   - Regras de conflito: registro novo entra; **a exclusão vence**; versão em dia entra; versão desatualizada: vence a alteração mais recente (no empate, fica a da nuvem).
   - **Toda tabela nova na nuvem precisa de Row Level Security**: um teste reprova se faltar. Ninguém apaga linhas de verdade.
   - Mudou um campo sincronizado no aparelho? Mude também a nuvem (migração nova em `supabase/migrations/`): um teste compara as duas.
23. **O motor de sincronização está pronto e testado** (etapa 2.4). Nada muda no app ainda: o botão de sincronizar chega na etapa 2.5. O nome de um banco agora tem no máximo **255 caracteres**, o mesmo limite da nuvem (um nome maior nunca sincronizaria).

   **Para quem desenvolve:**
   - O motor ([`src/core/sync/engine.js`](../src/core/sync/engine.js)) envia as pendências, recebe o que mudou e tem o "reenviar tudo para a nuvem" (`resendAll`). A conversão de campos entre o aparelho e a nuvem fica em [`src/core/sync/fields.js`](../src/core/sync/fields.js). Como funciona e o que acontece em cada conflito: [`supabase/README.md`](../supabase/README.md#como-o-aparelho-sincroniza).
   - O armazenamento ganhou `sync.applyRemote` (grava o que veio da nuvem sem passar por cima de alteração local não enviada) e `sync.markAllForResend`, descritos em [`STORE.md`](../src/core/rules/STORE.md).
   - Os testes simulam vários aparelhos com um armazenamento em memória ([`tests/helpers/memoryStore.js`](../tests/helpers/memoryStore.js)), que passa pelo mesmo teste de contrato do SQLite. Há também um teste com o SQLite de verdade e um **teste de convergência** com operações aleatórias (`tests/sync/`).
24. **Sincronização entre computadores** (etapa 2.5). Na tela inicial, o botão **Sincronização** conecta a conta deste computador a uma conta grátis na nuvem (e-mail e senha). Num segundo computador, entre na mesma conta da nuvem: os dados dos dois se juntam, e depois o app sincroniza sozinho. Veja o [Manual de Uso](../usage.md). **Nada novo para instalar** além do `npm install`.

   **Para quem desenvolve:**
   - O desktop fala com o Supabase pelo processo principal ([`src/desktop/cloud.js`](../src/desktop/cloud.js)), com `@supabase/supabase-js`. As telas nunca recebem os tokens: o login da nuvem fica em `data/nuvem/<conta>.bin`, criptografado pelo `safeStorage` ([`cloudSessionStore.js`](../src/desktop/cloudSessionStore.js)).
   - A URL e a chave **publishable** do projeto ficam em [`src/desktop/cloudConfig.js`](../src/desktop/cloudConfig.js). São públicas por definição: quem protege os dados é o Row Level Security. **Nunca** coloque no código a chave `sb_secret_`, a senha do banco ou o endereço de conexão (um teste reprova).
   - Variáveis para testes e desenvolvimento: `FINANCE_CLOUD_URL` e `FINANCE_CLOUD_KEY` (outro projeto) e `FINANCE_DISABLE_CLOUD=1` (sem nuvem).
   - Login por e-mail e senha **sem e-mail de confirmação**: o envio de e-mails grátis do Supabase só funciona para a equipe do projeto. As proteções e o atendimento de contas indevidas estão em [`supabase/README.md`](../supabase/README.md#contas-da-nuvem-sem-e-mail).
   - Ao entrar num segundo computador, `store.workspaces.adopt` passa os dados daqui para o workspace que já está na nuvem.
   - Os testes usam um **Supabase falso** ([`tests/helpers/fakeSupabase.js`](../tests/helpers/fakeSupabase.js)) com a biblioteca oficial. O teste de interface tem o cenário **nuvem**, com dois computadores, e nenhum teste fala com a nuvem de verdade.
   - **Backup diário da nuvem**, grátis: [`.github/workflows/backup-nuvem.yml`](../.github/workflows/backup-nuvem.yml), criptografado com AES-256. Configuração e restauração em [`supabase/README.md`](../supabase/README.md#backup-diário).
25. **O app no navegador (versão web)** (etapa 2.6a). O mesmo app, aberto num navegador, com a conta da nuvem: o que você faz na web aparece no desktop, e vice-versa. A publicação num endereço grátis vem na etapa 2.6b. As telas principais agora cabem na largura de um celular.

   **Para quem desenvolve:**
   - O navegador é **mais um aparelho**: tem o próprio banco (o armazenamento em memória do core, [`src/core/store/memoryStore.js`](../src/core/store/memoryStore.js), guardado no IndexedDB) e usa as mesmas regras e o mesmo motor de sincronização do desktop. O runtime da web fica em [`src/platform/web/webRuntime.js`](../src/platform/web/webRuntime.js), e os repositórios em `src/repositories/web/`.
   - Na web, a conta do app **é a conta da nuvem**. O login vale só enquanto a aba está aberta. "Sair" sincroniza e apaga os dados do navegador, a menos que ainda haja alterações sem enviar; aí elas ficam guardadas para a próxima entrada.
   - **Build:** `npm run build:web` gera o site em `dist-web/` (`FINANCE_TARGET=web`), com uma CSP que só deixa conectar ao projeto do Supabase. Para desenvolver: `npm run dev-web` (http://localhost:1235). As telas do desktop abertas num navegador continuam mostrando "Abra pelo aplicativo".
   - O código da web e a biblioteca do Supabase ficam num arquivo separado, carregado sob demanda: o desktop nunca o carrega. A lógica da conta da nuvem que o desktop e a web compartilham está em [`src/core/sync/cloudAccount.js`](../src/core/sync/cloudAccount.js), e as categorias padrão em [`src/core/defaultCategories.js`](../src/core/defaultCategories.js).
   - O teste de interface tem o cenário **web**: cadastro e login na web, a conta do desktop vista na web, lançar e sincronizar, e **seis telas na largura de um celular (375 px) sem rolagem para os lados**.
26. **A versão web está publicada**, de graça, no GitHub Pages: **https://teogenes18.github.io/Sistema_gerencia_financas/** (etapa 2.6b). Entre com a conta da nuvem; veja o [Manual de Uso](../usage.md).

   **Para quem desenvolve:**
   - A cada mudança na `main`, o workflow [`.github/workflows/web.yml`](../.github/workflows/web.yml) instala as dependências do `package-lock.json`, **roda todos os testes** (se algum falhar, nada é publicado), gera a versão web e publica. Também dá para rodar à mão em **Actions → Publicar a versão web → Run workflow**.
   - O `npm run build:web` grava, além da CSP, o `dist-web/config.json` com o projeto da nuvem ([`scripts/web-config.mjs`](../scripts/web-config.mjs)).
   - O teste de interface serve o site no mesmo caminho do GitHub Pages (`/Sistema_gerencia_financas/`), e não na raiz.
   - O GitHub Pages não permite cabeçalhos de segurança próprios: a CSP vai no próprio HTML, e o `frame-ancestors` (contra páginas que embutem o site) não vale assim. Não há senhas nem dados no HTML: o login e os dados passam pela API do Supabase.
27. **App Android** (etapa 2.7). É a versão web dentro de um app, gerada pelo GitHub (ninguém precisa instalar o Android Studio). Como gerar, instalar no celular e a chave da equipe: [`android/README.md`](../android/README.md). **Nada novo para instalar** além do `npm install`.

   **Para quem desenvolve:**
   - Capacitor 8 ([`capacitor.config.json`](../capacitor.config.json)), com o mesmo identificador do desktop. O Capacitor 9 exige o Node.js 24, e o projeto usa o 22.
   - [`.github/workflows/android.yml`](../.github/workflows/android.yml): roda os testes, gera o APK (assinado com a chave da equipe na `main`, conferido pelo `apksigner`) e **testa o app num emulador Android** ([`tests/android/smoke.mjs`](../tests/android/smoke.mjs)).
   - O Android não copia os dados do app para backups nem para outro celular. O app só pede acesso à internet, e o botão "voltar" volta para a tela anterior.
   - **A chave da equipe nunca vai para o repositório** (`*.jks` e `*.keystore` estão no `.gitignore`). Ela fica nos segredos do GitHub e com a equipe.
   - O `index.html` ganhou a tag `viewport`. Sem ela, o celular abria a página encolhida, como numa tela de computador (980 px). O teste de interface agora simula um celular de verdade e reprova se a tag sumir.
28. **Interface de celular** (etapa 2.8). Em telas com menos de 600 px (no navegador do celular, no app Android ou numa janela estreita do desktop):
   - barra de navegação embaixo e botão **"+"** para lançar;
   - extrato compacto: tocar edita, **deslizar para a esquerda exclui** (com confirmação), e o **⋮** faz o mesmo sem gestos;
   - janelas em tela cheia e teclado numérico no Valor.

   Celular deitado e tablet usam as telas de computador. Veja o [Manual de Uso](../usage.md).

   **Para quem desenvolve:**
   - O `useIsMobile()` ([`src/hooks/useIsMobile.js`](../src/hooks/useIsMobile.js)) decide: menos de 600 px (`sm` do tema) é celular.
   - Os componentes estão em `src/components/`:
     - `AppShell` (moldura com a barra inferior);
     - `MobileNav`;
     - `ResponsiveDialog` (janela em tela cheia no celular; use-o nas janelas com formulário);
     - `TransactionRowMobile`, com o gesto de deslizar, cujas regras estão em `swipe.js` e têm testes.
   - **Todo gesto precisa de uma alternativa com botão**, e as áreas de toque precisam ter ao menos 48 px: o teste de interface confere.
   - O teste de interface da web simula celulares de verdade em vários tamanhos:
     - **320, 375 e 414 px**, em pé: seis telas sem rolagem para os lados, a barra, o "+", a janela em tela cheia, o teclado decimal, o "⋮", o toque, deslizar para excluir e o "+" sem cobrir o extrato;
     - **celular deitado e tablet**: as telas de computador.
   - O app Android redimensiona a tela quando o teclado abre (`adjustResize`). O workflow do Android tira Enter e quebras de linha do fim das senhas coladas nos segredos.
29. **Atualizações de segurança** (etapa 2.9a). Nada muda no uso. ⚠️ **Rode `npm install` de novo** depois de baixar esta versão.
   - O **Electron foi do 38 para o 45**. O 38 já não recebia correções de segurança: a equipe do Electron só corrige as três versões mais recentes.
   - O **React Router foi do 6 para o 7**, que corrige falhas de redirecionamento.
   - O `npm audit` agora mostra **0 falhas**.

   **Para quem desenvolve:**
   - **O `npm install` não baixa mais o Electron.** Ele é baixado na primeira vez que o app abre (`npm start`, `npm run dev` ou os testes de interface): são cerca de 160 MB para baixar e 360 MB depois de instalado, e fica em `node_modules/electron/dist`. Com pouco espaço no disco C:, defina antes a variável `electron_config_cache` com uma pasta em outro disco. O `npm run dist` guarda a sua cópia em `%LOCALAPPDATA%\electron\Cache`. Para usar outro disco, gere o instalador com `npm run build && npx --yes electron-builder@26.18.1 --win --publish never -c.electronDownload.cache=D:\cache-electron`.
   - **Importe de `react-router`**, e não de `react-router-dom`. Na versão 7, o `react-router-dom` só repassa o `react-router`, e o Parcel não consegue montá-lo (ele não lê o campo `exports` do pacote).
   - As versões corrigidas do `semver` (usado pelo `electron-updater`) e do `uuid` (usado pelo Sequelize) são forçadas em `overrides`, no `package.json`. O `crypto-browserify` saiu: nenhuma tela o usava.
   - **Próxima atualização do Electron (46):** ela remove as funções síncronas do `safeStorage` (`encryptString`, `decryptString` e `isEncryptionAvailable`), que protegem a chave do banco (`chave.bin`) e o login da nuvem. No 45 elas ainda funcionam, só marcadas como obsoletas. Antes de ir para o 46, troque-as pelas versões `Async` em [`encryptionKey.js`](../src/server/database/encryptionKey.js) e [`cloudSessionStore.js`](../src/desktop/cloudSessionStore.js). O `decryptStringAsync` lê o que a versão síncrona gravou.
30. **Visual novo: azul-petróleo, modo escuro e "esconder valores"** (etapa 2.9b). ⚠️ **Rode `npm install`**: entrou a fonte Inter (`@fontsource/inter`) no lugar da Roboto.
   - **Cores novas** em todas as telas, com fundo levemente azulado em vez de branco puro, e **modo escuro** (lua/sol na barra superior; no celular, em "Mais").
   - **Barra superior com o menu** (Início, Bancos, Categorias e Gráficos) no computador.
   - **Tela inicial nova:**
     - resumo do mês (saldo, receitas, despesas e resultado);
     - extrato com o ícone de cada categoria;
     - gastos do mês por categoria e saldo de cada banco.
   - **Esconder valores:** o olho do resumo troca os valores por "R$ •••••" em todas as telas.
   - **Mostrar senha:** o olho dentro dos campos de senha (login, cadastro e sincronização).
   - **Login e cadastro** com a faixa colorida ao lado.

   **Para quem desenvolve:**
   - **Toda cor vem de [`src/theme/tokens.js`](../src/theme/tokens.js)**, nos dois modos. O tema do MUI é montado em [`createAppTheme.js`](../src/theme/createAppTheme.js). Não escreva cores fixas nas telas: use o tema (`text.secondary`, `primary.main`...) ou `theme.palette.app` (ex.: `app.hero`, `app.accentSoft`).
   - O teste [`tests/renderer/theme.test.js`](../tests/renderer/theme.test.js) confere o **contraste** (WCAG AA) de cada combinação de cores, nos dois modos. Trocou uma cor? Rode `npm test`.
   - **Valores em reais:** use `money(valor)` de `usePreferences()` ([`PreferencesContext.jsx`](../src/context/PreferencesContext.jsx)), e não `Intl.NumberFormat` direto. Assim o "esconder valores" vale também na tela nova.
   - O modo escuro e o "esconder valores" ficam no armazenamento local do aparelho ([`src/theme/preferences.js`](../src/theme/preferences.js)), e não na nuvem.
   - **Campos de senha:** use [`PasswordField`](../src/components/PasswordField.jsx), que já traz o botão de olho. Nos testes de interface, procure o campo com `getByLabel('Senha', { exact: true })`, porque o botão "Mostrar senha" também tem "senha" no nome.
   - **Barra superior:** [`TopBar`](../src/components/TopBar.jsx). O menu é feito de links: nos testes, use `getByRole('link', { name: 'Bancos', exact: true })`.
   - O `useIsMobile()` agora decide já no primeiro desenho da tela (`noSsr`). Antes, a tela aparecia por um instante com a interface de computador, e no celular isso podia criar rolagem para os lados.
   - A tela inicial e o teste de interface também foram conferidos no modo escuro: o axe audita Início, Bancos, Categorias e Gráficos nos dois modos.
31. **Logo nova** (etapa 2.9c). É o F de Finanças com uma moeda de lado, no estilo da moeda de R$ 1 (anel dourado, centro prateado e a serrilha na borda), sobre o quadrado azul-petróleo. Ela aparece:
   - no ícone do app e do instalador do Windows;
   - no ícone e na tela de abertura do app Android (antes era a do Capacitor);
   - no ícone da aba do site e no atalho do celular;
   - na barra superior e no login.

   A aba do site passou a se chamar "Gerenciador de Finanças", como o app (antes era "Gerenciador Financeiro"). **Nada novo para instalar.**

   **Para quem desenvolve:**
   - **A logo é desenhada em SVG:**
     - [`assets/logo.svg`](../assets/logo.svg): a logo completa;
     - [`logo-marca.svg`](../assets/logo-marca.svg): só o desenho, sem o fundo;
     - [`logo-uma-cor.svg`](../assets/logo-uma-cor.svg): numa cor só.
   - **Os ícones saem da logo.** Depois de mudar a logo, rode `npx electron scripts/brand-assets.cjs`: ele gera `assets/icon.png`, `assets/icon.ico`, `assets/apple-touch-icon.png` e os ícones e telas de abertura do Android. Ele substitui o antigo `scripts/android-icons.cjs`.
   - No app, a logo é o componente [`BrandMark`](../src/components/BrandMark.jsx). O `assets/logo.png` e o `assets/logo.ico` antigos saíram.
   - O teste [`tests/renderer/brand.test.js`](../tests/renderer/brand.test.js) confere a logo e os ícones:
     - os tamanhos do `.ico` e do Android;
     - a cor de fundo do ícone adaptativo;
     - o ícone da aba.
32. **Revisão e documentação da Fase 2** (etapa 2.9d). Nada muda no uso nem na instalação.
   - **O código das telas ficou 78% menor** (de 9,5 MB para 2,1 MB), e o app e o site abrem mais rápido. Antes, todos os componentes do MUI e os mais de 2 mil ícones iam juntos, embora o app use poucas dezenas.
   - **Documentos novos:**
     - [arquitetura](./arquitetura.md): como o projeto está organizado;
     - [manual da equipe](./operacao.md): segredos, publicação de versões, nuvem e o que fazer quando algo dá errado;
     - este histórico, que saiu do README. O README ficou curto, com o resumo e as últimas mudanças.

   **Para quem desenvolve:**
   - **Importe cada componente e cada ícone do MUI pelo próprio caminho:** `import Button from '@mui/material/Button'` e `import Add from '@mui/icons-material/Add'`. Não use `import { Button } from '@mui/material'`, porque o Parcel não lê o campo `exports` dos pacotes e leva a biblioteca inteira. `useTheme`, `ThemeProvider` e `createTheme` vêm de `@mui/material/styles`. Um teste ([`tests/renderer/imports.test.js`](../tests/renderer/imports.test.js)) reprova se aparecer a importação de uma vez.
   - O endereço e a chave publishable da nuvem ficam em [`src/core/cloudProject.js`](../src/core/cloudProject.js), usados pelo desktop, pela web e pelo Android. O `src/desktop/cloudConfig.js` só lê as variáveis de ambiente dos testes.
33. **Site oficial** (etapa 3.1, início da Fase 3). O site do app está em **https://teogenes18.github.io/Sistema_gerencia_financas/**. O app web **mudou de endereço** para **https://teogenes18.github.io/Sistema_gerencia_financas/app/**. Quem salvou o endereço antigo cai no site, e o botão "Usar no navegador" leva ao app. Nada novo para instalar.

   **Para quem desenvolve:**
   - O site fica em [`site/`](../site): só HTML e CSS, sem scripts, com as cores do app (um teste compara com `src/theme/tokens.js`) e capturas reais do app em `site/img/`.
   - **Builds:**
     - `npm run build:site` gera o site em `dist-pages/`, com uma CSP que proíbe scripts e conexões;
     - `npm run build:pages` junta o site e o app ([`scripts/pages.mjs`](../scripts/pages.mjs)), e é o que o workflow publica no GitHub Pages.
   - **Teste de interface:**
     - o cenário web agora começa pelo site: a CSP, as imagens, o menu e os celulares de 375 e 320 px sem rolagem para os lados;
     - depois entra no app pelo botão "Usar no navegador";
     - o `npm run test:e2e` gera o site junto.
34. **Downloads no site e versões publicadas pelo GitHub** (etapa 3.2). Uma versão nova agora é publicada **enviando uma tag** `vX.Y.Z` (passo a passo no [manual da equipe](./operacao.md#3-publicar-uma-versão)). O GitHub gera o instalador do Windows e o APK assinado e publica tudo num Release, com o SHA-256 de cada arquivo. A seção "Comece agora" do site passa a mostrar os downloads, com o tamanho, o SHA-256 e as explicações do aviso do Windows (SmartScreen) e da instalação no Android. Nada novo para instalar.

   **Para quem desenvolve:**
   - **O workflow [`versao.yml`](../.github/workflows/versao.yml):**
     - confere que a tag é a versão do `package.json`;
     - reaproveita o workflow do Android (`workflow_call`: os testes, o APK assinado e o emulador);
     - gera o instalador numa máquina Windows;
     - publica o Release com nomes fixos (`Gerenciador-de-Financas-Windows.exe` e `Gerenciador-de-Financas-Android.apk`) e o `SHA256SUMS.txt`;
     - pede uma nova publicação do site na `main`, porque o GitHub Pages só publica a partir dela.
   - **Tags de teste:** uma tag como `v1.2.3-teste.1` vira pré-lançamento, e o site e a atualização automática não a usam.
   - **APK das versões:** o `versionCode` sai da versão (1.2.3 vira 1002003), sempre acima dos APKs da `main` e dos pull requests.
   - **O site sem scripts:** os downloads entram no HTML na hora do build. O [`scripts/site-release.mjs`](../scripts/site-release.mjs) copia `site/` para `.site-build/` e troca o bloco entre `<!-- downloads:inicio -->` e `<!-- downloads:fim -->` pela última versão publicada. Sem versão, ou sem internet no computador, mostra "Em breve". No GitHub, uma falha da consulta interrompe a publicação. Para testar com uma versão de exemplo: `SITE_RELEASE_FILE=arquivo.json npm run build:site`.
35. **Privacidade, termos de uso e a seção "Equipe" do site** (etapa 3.3). Nada novo para instalar.
   - **[Política de Privacidade](https://teogenes18.github.io/Sistema_gerencia_financas/privacidade.html)**, pela LGPD:
     - os dados que ficam só no aparelho e os que vão para a nuvem com a sincronização;
     - os fornecedores (Supabase e GitHub, com as cópias de segurança de 30 dias fora do Brasil);
     - por quanto tempo os dados ficam;
     - os direitos de cada pessoa e a ANPD.
   - **[Termos de Uso](https://teogenes18.github.io/Sistema_gerencia_financas/termos.html):**
     - o app não é banco nem dá conselho financeiro;
     - a senha da nuvem não é recuperável;
     - o que não é permitido;
     - a disponibilidade e a limitação de responsabilidade.
   - **Seção "Equipe":** só aparece quem autorizar, pelo formulário **"Equipe: quero aparecer no site"** nas Issues do GitHub. Por enquanto a lista está vazia, e a seção não aparece.
   - **"Código público" no lugar de "código aberto"** no site e no login, enquanto o projeto não tiver uma licença.

   **Para quem desenvolve:**
   - O [`scripts/site-build.mjs`](../scripts/site-build.mjs) prepara o site (antes era o `site-release.mjs`, que agora só cuida dos downloads) e troca os blocos marcados:
     - os downloads;
     - a Equipe, de [`site/equipe.json`](../site/equipe.json), que é validada: sem autorização, o build falha;
     - o contato, de [`site/projeto.json`](../site/projeto.json).
   - O site agora tem três páginas (`index`, `privacidade` e `termos`), cada uma com a CSP que proíbe scripts.
   - O manual da equipe ganhou:
     - o procedimento para **apagar uma conta da nuvem e os dados dela**. Só apagar o usuário deixa os dados no workspace;
     - como pôr alguém na seção Equipe e tirar.
   - Um teste reprova "código aberto" no site e no app enquanto não houver um arquivo `LICENSE`.
36. **Revisão do site** (etapa 3.4, última da Fase 3). Nada novo para instalar.
   - **Mais leve:** as capturas do app passaram para JPEG, e as três somam 273 KB em vez de 690 KB. O site abre mais rápido no celular.
   - **Prévia ao compartilhar:** ao mandar o link no WhatsApp ou nas redes, aparece a imagem do app ([`site/static/compartilhar.png`](../site/static/compartilhar.png), 1200 × 630), o título e o resumo (Open Graph).
   - **Buscadores:** cada página diz o seu endereço oficial (`canonical`), e o [`sitemap.xml`](../site/static/sitemap.xml) lista as páginas.
   - **Página 404 própria:** um endereço que não existe mostra a página do site, com os links para o início e para o app, em vez da página do GitHub.

   **Para quem desenvolve:**
   - **A 404:** o GitHub Pages a mostra em qualquer pasta, por isso ela é gerada à parte, com o endereço completo (alvo `pagina404` do Parcel, em `dist-404/`), e só usa links absolutos.
   - **O que vai como está:** o [`scripts/pages.mjs`](../scripts/pages.mjs) `--site` junta a 404 e os arquivos de `site/static/` (a imagem de compartilhamento e o mapa do site), sem trocar os nomes. A prévia precisa de um endereço fixo.
   - **Para trocar a imagem de compartilhamento:** substitua `site/static/compartilhar.png` por outra de 1200 × 630 px (um teste confere o tamanho).
   - **Teste de interface:**
     - o servidor do teste responde como o GitHub Pages: o `404.html` nos endereços que não existem;
     - o cenário web confere a 404 (com os estilos) e a imagem de compartilhamento e o mapa do site publicados.
37. **Ajuda e sugestões e o contato do projeto** (etapa 4.1, início da Fase 4). Nada novo para instalar.
   - **No app:** o ícone de interrogação na barra de cima (no celular, em "Mais") abre **Ajuda e sugestões**, com quatro opções:
     - "Encontrei um problema" e "Tenho uma sugestão", que são formulários nas Issues do GitHub;
     - "Escrever para a equipe";
     - o manual.
   - **E-mail do projeto:** **contato.gerenciadorfinancas@gmail.com**, também na Política de Privacidade e nos Termos de Uso.
   - **Site:**
     - "Colaboradores" no rodapé, com o link para a página do GitHub que lista quem contribuiu;
     - a mesma linha aparece na seção Equipe, quando ela tiver integrantes;
     - uma pergunta frequente nova: como avisar um problema.
   - **[Guia para quem vai testar](./roteiro-de-testes.md):** como instalar a versão de teste, o que experimentar e como contar o que achou.
   - Abaixo de 1200 px, o "Sair" da barra superior também fica só com o ícone, para a barra caber numa linha.

   **Para quem desenvolve:**
   - **Links de ajuda:** ficam em [`src/core/helpLinks.js`](../src/core/helpLinks.js). As telas pedem um link pelo nome.
   - **No desktop:** o canal `openHelpLink` do processo principal só abre os endereços dessa lista, com `shell.openExternal`. Um teste confere que é o único lugar que abre endereços externos.
   - **Na web e no Android:** o [`HelpService`](../src/services/HelpService.js) abre o link no navegador.
   - **Formulários das Issues:** `problema.yml` e `sugestao.yml`, com o aviso de que tudo fica público, e o `config.yml`, que aponta para a Política de Privacidade nos assuntos privados.
38. **Excluir a conta pelo próprio app** (etapa 4.2, LGPD). A nuvem ganhou uma função nova: a migração `supabase/migrations/20261226120000_excluir_conta.sql`, aplicada no projeto em 2026-12-25 ([`supabase/README.md`](../supabase/README.md#projeto-e-migrações-aplicadas)). Quem montar outro projeto do Supabase precisa aplicá-la também.
   - **Onde:** na tela **Sincronização → Excluir a conta**, a pessoa apaga a conta da nuvem e todos os dados dela. O app pede a senha da nuvem e a confirmação "Entendo que não dá para desfazer".
   - **No computador:** os dados continuam no computador e ficam prontos para subir de novo, se a pessoa criar outra conta.
   - **Na web:** a conta do app é a da nuvem. Os dados do navegador também somem, até as cópias de segurança guardadas nele, e o login avisa que a conta foi excluída.
   - **Na Política de Privacidade:** agora ela diz que a exclusão pode ser feita no próprio app.

   **Para quem desenvolve:**
   - **Nuvem:** a função `delete_my_account()` (security definer) apaga:
     - os workspaces em que a pessoa é o único membro, e os dados deles vão junto;
     - nos compartilhados, só a participação dela;
     - por último, a conta (`auth.users`).

     A pessoa conectada continua sem poder apagar nada direto nas tabelas.
   - **Aparelhos:** `deleteCloudAccount` ([`src/core/sync/cloudAccount.js`](../src/core/sync/cloudAccount.js)) confere a senha e chama a função.
     - **Desktop:** marca tudo para reenvio (`markAllForResend`) e desconecta. O canal é `cloudDeleteAccount`.
     - **Web:** apaga o IndexedDB da conta e as cópias (`removePrefix`).
   - **O aviso do login depois de sair** (alterações pendentes na web, ou conta excluída) agora fica no `AuthContext` (`logout({ notice })`). Antes ele ia na navegação e podia se perder, porque a proteção das rotas leva ao login primeiro.
   - **Testes:**
     - `tests/cloud/deleteAccount.test.js`;
     - novos casos em `tests/desktop/cloud.test.js` e `tests/web/webRuntime.test.js`;
     - o teste de interface exclui pela web a conta criada no cenário;
     - o Supabase falso esquece o login da conta excluída, como o de verdade.
39. **Correções do teste simulado com pessoas** (etapa 4.3). Sem pessoas para testar agora, a equipe simulou duas: uma no celular (360 px), que nunca usou o app, e outra num notebook, importando o extrato do banco. Elas seguiram o [guia para quem vai testar](./roteiro-de-testes.md) na versão web, com a nuvem falsa dos testes. Nada novo para instalar.
   - **Graves:**
     - **Valores com ponto de milhar:** "1.250,00" no saldo do banco, ou "3.500,00" numa transação, viravam **R$ 1,25** e **R$ 3,50**, sem aviso. Os campos de valor agora entendem o jeito brasileiro (`1.250,00`, `1250,5`) e também o ponto decimal (`45.90`), e mostram "R$" na frente.
     - **Despesa lançada como receita:** o tipo vinha em "Receita", numa lista que ninguém olha. Agora são dois botões grandes no alto, **Despesa** (o padrão) e **Receita**.
     - **Web e Android pediam a senha toda vez:** o login não ficava guardado, e sem internet não dava nem para abrir os dados. A tela de entrar ganhou **"Continuar conectado neste aparelho"**, marcada por padrão (decisão do usuário em 2026-12-25). Com ela, o app abre direto, até sem internet. Num computador emprestado, a pessoa desmarca, e o login vive só enquanto a página estiver aberta.
   - **Importação:**
     - **"Preencher as que faltam"** escolhe o tipo e a categoria de todas as linhas incompletas de uma vez. Antes era uma por uma, e um extrato real tem dezenas de linhas.
     - no modo escuro, o exemplo de arquivo estava ilegível (fundo claro com letras claras).
   - **Cadastro:** depois de criar a conta, a pessoa já entra no app. Antes voltava para a tela de login e tinha que digitar tudo de novo.
   - **Tela inicial:**
     - quem está começando vê por onde começar: "Lançar a primeira transação" e "Cadastrar um banco";
     - no celular, a categoria e o banco de cada transação aparecem em até duas linhas (antes, "Alimentação" virava "Alimenta…").
   - **Formulário da transação:** "Nova" e "Editar" têm os mesmos campos, na mesma ordem; antes eram duas cópias, em ordens diferentes. "Nova" também ganhou "Nenhum (sem banco)".
   - **Gráficos:**
     - no celular, os filtros ocupam a largura toda;
     - a legenda era anunciada a leitores de tela como "[object Object] legend icon";
     - a data da dica aparece como 25/12/2026.
   - **Textos:**
     - "Olá, Carla" no lugar de "Bem-vindo";
     - "1 transação" e "2 transações" no lugar de "transação(ões)", em todas as mensagens;
     - "Voltar para o início" no lugar de "Voltar para o Dashboard";
     - "Salvar banco" no lugar de "Salvar Conta";
     - a busca do extrato com um texto que cabe no celular.

   **Para quem desenvolve:**
   - **Valores:**
     - `parseMoneyText`, `parseMoneyInput` e `formatMoneyInput` ficam em [`src/core/money.js`](../src/core/money.js). A leitura é a mesma da importação: `parseAmount` passou a usá-la e continua recusando o zero.
     - o campo é o [`MoneyField`](../src/components/MoneyField.jsx), com texto, `inputMode="decimal"` e as regras `positiveMoneyRules` e `balanceMoneyRules`. Não use `type="number"` para dinheiro.
   - **Transação:** os campos de "Nova" e "Editar" estão em [`TransactionFields`](../src/components/TransactionFields.jsx).
   - **Plural:** `contar(n, singular, plural)` fica em [`src/core/text.js`](../src/core/text.js).
   - **Continuar conectado** ([`webRuntime.js`](../src/platform/web/webRuntime.js)):
     - o cliente do Supabase guarda o login (`persistSession`) num armazenamento próprio. Com a caixa marcada, ele vai para o `localStorage`, na chave `financas-login`; sem ela, fica na memória da página. A escolha fica em `financas-continuar-conectado`;
     - ao abrir o app, `restoreSession()` confere o login com `getUser`. Se a nuvem recusar (conta excluída), esquece o login. Sem resposta em 5 s, ou sem rede, abre os dados do IndexedDB (`openWorkspace(user, { offline: true })`);
     - o desktop não muda: lá o login local é pedido a cada abertura.
   - **Erros de rede:** o teste de "sem internet" virou `isOfflineError`, em [`cloudAccount.js`](../src/core/sync/cloudAccount.js).
   - **Testes:**
     - `tests/core/moneyInput.test.js`;
     - 7 casos de "continuar conectado" em `tests/web/webRuntime.test.js`;
     - o teste de interface digita valores como `1.000,00` e `45,90`, usa os botões de tipo e o "Preencher as que faltam", confere que o cadastro entra direto e que recarregar a página não pede o login (e pede, com a caixa desmarcada).
40. **Preparação do lançamento da 1.0.0** (etapa 4.4, sem a licença e a seção Equipe, que ficam para depois). Nada novo para instalar.
   - **Revisão dos textos legais** (feita pela equipe, sem advogado):
     - **Exatidão:** a política, os termos e o site diziam que a nuvem é "só se você quiser" e que os dados ficam "só no seu aparelho". Isso vale só para o computador: no navegador e no Android, a conta do app é a conta da nuvem, e os dados vão também para lá. Os textos agora dizem isso.
     - **Política de Privacidade:**
       - direito à portabilidade (o arquivo de backup);
       - prazo de resposta de 15 dias (art. 19);
       - por que não há encarregado de dados: o projeto é agente de pequeno porte (Resolução CD/ANPD nº 2/2022), e o canal é o e-mail do projeto;
       - as cópias no GitHub são uma transferência internacional (art. 33) e por isso vão criptografadas.
     - **Termos de Uso:** a recuperação da senha esquecida só funciona no computador. No navegador e no Android, a senha é a única forma de entrar.
     - **Tela de entrar:** "Seus dados ficam criptografados" virou "Só você vê os seus dados, com conexão segura". No navegador, os dados guardados no aparelho não são criptografados.
     - **Fica pendente:** a política identifica a controladora só como "uma equipe de estudantes". A LGPD (art. 9º) pede a identificação, e isso fica para a decisão sobre a seção Equipe.
   - **Notas da versão:** as novidades de cada versão ficam em `docs/versoes/X.Y.Z.md`, escritas para quem usa o app, e vão para a página do Release. O workflow recusa uma versão para todo mundo sem esse arquivo. A primeira é a [`1.0.0`](./versoes/1.0.0.md).
   - **Manual da equipe:** o passo de escrever as notas antes da tag ([seção 3](./operacao.md#3-publicar-uma-versão)).
41. **Tela de boas-vindas** (etapa 4.5, depois do lançamento da 1.0.0). Nada novo para instalar.
   - **Pesquisa:** como os apps de finanças abrem (Revolut, Nubank e Monzo) e os guias de animação de abertura: curta, uma transição para a tela seguinte e não uma espera, pulável com um toque e sem movimento para quem pede menos movimento no sistema. As cinco propostas ficaram no canvas de visual, página "Abertura", e em imagens em [`docs/propostas/abertura/`](./propostas/abertura/). A escolhida foi a A.
   - **Carregamento:** o "Carregando..." virou a [`SplashScreen`](../src/components/SplashScreen.jsx), a marca parada no centro sobre o azul-petróleo, igual à tela de abertura do Android.
   - **Boas-vindas** ([`Welcome.jsx`](../src/pages/Welcome.jsx), na rota `/`, só para quem não está conectado):
     - a animação parte desse mesmo quadro: a moeda pula girando e brilha, a marca sobe para o topo e o resto aparece. Cerca de 1,7 s;
     - a marca está em [`LogoMark`](../src/components/LogoMark.jsx), em SVG, para a moeda animar separada do F (é o desenho de `assets/logo-marca.svg`: se a logo mudar, mude os dois);
     - um toque, clique ou tecla pula a animação; com "reduzir movimento" no sistema, a tela abre pronta; ela roda uma vez por abertura do app;
     - os botões dependem do aparelho: no computador com contas, "Já tenho conta" e "Criar outra conta"; nos outros casos, "Criar conta grátis" e "Já tenho conta";
     - os espaços encolhem em telas baixas (a janela do computador tem uns 660 px de altura). Numa tela muito baixa, dá para rolar.
   - **Rotas:** `/` mostra a boas-vindas, e endereços desconhecidos voltam para ela. Sair continua levando para o login.
   - **Testes:** o teste de interface passa pela boas-vindas em todos os cenários (desktop, nuvem, web e o app empacotado), confere a ordem dos botões, que a animação termina, que um toque a pula e que, com "reduzir movimento", ela não roda. O do Android confere a boas-vindas e que o "voltar" leva de volta a ela. Interface: 228 verificações.
42. **Preparação da versão 1.1.0**, que leva a tela de boas-vindas (item 41) ao Windows e ao Android. Nada novo para instalar.
   - **Versão:** `package.json` e `package-lock.json` em 1.1.0 (`npm version 1.1.0 --no-git-tag-version`).
   - **Notas da versão:** [`docs/versoes/1.1.0.md`](./versoes/1.1.0.md), com as novidades e como atualizar em cada aparelho.
   - **Arquitetura:** a [seção 5](./arquitetura.md#5-segurança) dizia que o login na web vale só enquanto a aba está aberta. Desde o item 39, com "Continuar conectado", ele fica guardado no aparelho. A seção 6 ganhou a abertura e a tela de boas-vindas.
   - **Formulário de problema:** o exemplo de versão passou a 1.1.0.
   - **Publicação:** depois do merge, a tag `v1.1.0` gera o instalador e o APK e publica o Release ([manual da equipe, seção 3](./operacao.md#3-publicar-uma-versão)).
43. **Gráfico de pizza no celular** (problema relatado pelo usuário). Nada novo para instalar.
   - **O problema:** abaixo de 900 px (`md`), o gráfico e a lista das categorias ficam um embaixo do outro, e a tela mostrava só a lista. Medido no app: a área do gráfico tinha 400 px de altura a 1280 px e **0 px** a 375 px, sem nenhuma fatia desenhada.
   - **A causa:** a caixa do gráfico, em [`Charts.jsx`](../src/pages/Charts.jsx), tinha `flex: 1` e `height: 400`. Lado a lado, o `flex: 1` cuida da largura. Um embaixo do outro, ele passa a cuidar da altura, partindo de zero, e toma o lugar dos 400 px. Como dentro da caixa só há o gráfico, que ocupa 100% dela, nada a fazia crescer.
   - **A correção:** o `flex: 1` só vale lado a lado (`flex: { md: 1 }`). No celular a altura é fixa, de 320 px, e o raio da pizza diminui de 130 para 110 px. A lista ocupa a largura toda.
   - **Teste:** o teste de interface abre a pizza no celular (375 px) e confere a altura e as fatias. Com o código antigo, ele reprova ("0px, 0 fatia(s)"); com o novo, passa (320 px). Interface: 229 verificações.
   - **Por que não foi pego antes:** no celular, o teste só conferia que a tela de Gráficos não rola para os lados, e com o gráfico que abre primeiro, o de barras.
44. **"Colaboradores" mostra quem contribuiu em todo o período** (pedido do usuário). Nada novo para instalar.
   - **O problema:** o link "Colaboradores", no rodapé do site, abria a página de colaboradores do GitHub, que mostra por padrão só os últimos 3 meses. Como só uma pessoa fez commits nesse período, as outras não apareciam.
   - **A correção:** o link ganhou `?all=1`, o endereço que o próprio GitHub usa quando se escolhe o período "All". Conferido abrindo o endereço direto: aparecem Teogenes18, Caique-Souza1, nicolas34218 e alexandrekawan7.
   - **Limite do GitHub:** a página só lista quem tem commits na `main` feitos com um e-mail ligado à conta do GitHub. Quem participou sem commit (ou com outro e-mail) não aparece ali; para isso existe a seção Equipe do site.
   - **Teste:** `tests/web/site.test.js` reprova um link de colaboradores sem `?all=1`.
45. **Preparação da versão 1.1.1**, que leva a correção do gráfico de pizza (item 43) ao Windows e ao Android. Nada novo para instalar.
   - **Versão:** `package.json` e `package-lock.json` em 1.1.1.
   - **Notas da versão:** [`docs/versoes/1.1.1.md`](./versoes/1.1.1.md).
   - **Formulário de problema:** o exemplo de versão passou a 1.1.1.
   - O link "Colaboradores" (item 44) é do site e já está no ar: não depende da versão.
   - **Publicação:** depois do merge, a tag `v1.1.1` gera o instalador e o APK e publica o Release.

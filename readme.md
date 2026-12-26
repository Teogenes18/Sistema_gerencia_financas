# Gerenciador de Finanças 💰

O **Gerenciador de Finanças** é um app para controlar receitas e despesas no **computador (Windows)**, no **navegador** e no **celular Android**. Os dados ficam no próprio aparelho, e o app funciona sem internet. A **sincronização**, grátis e opcional, junta tudo numa conta na nuvem.

- **Site oficial:** https://teogenes18.github.io/Sistema_gerencia_financas/
- **Versão web (o app no navegador):** https://teogenes18.github.io/Sistema_gerencia_financas/app/
- **Como usar:** [Manual de Uso](./usage.md)
- **Como o projeto está organizado:** [Arquitetura](./docs/arquitetura.md)

---

## ⚠️ Atualizou o projeto? Leia isto primeiro

> **Em resumo, depois de baixar as alterações (`git pull`):**
> 1. Use o **Node.js 22.12 ou mais recente** (`node -v`).
> 2. Rode **`npm install`**. Não é preciso Visual Studio, Python nem recompilar nada.
> 3. Abra o app (`npm start`). Na primeira vez:
>    - o **Electron é baixado sozinho** (cerca de 160 MB);
>    - o banco de dados é **atualizado e criptografado sozinho**, com cópia de segurança antes. Nada é apagado.
> 4. Antes de enviar alterações, rode **`npm test`** (e `npm run test:e2e` se mexeu nas telas).

**As últimas mudanças** (todas as anteriores, com detalhes, estão no [histórico de mudanças](./docs/historico-de-mudancas.md)):
- **Versão 1.1.1**: leva a correção do gráfico de pizza ao Windows e ao Android; notas em [`docs/versoes/1.1.1.md`](./docs/versoes/1.1.1.md) (item 45).
- **Link "Colaboradores" do site**: abria só os últimos 3 meses do GitHub; agora mostra todo o período (item 44).
- **Gráfico de pizza no celular**: aparecia só a lista das categorias, porque a área do gráfico ficava com 0 px de altura (item 43).
- **Versão 1.1.0**: as notas em [`docs/versoes/1.1.0.md`](./docs/versoes/1.1.0.md), e a arquitetura corrigida sobre o login na web (item 42).
- **Tela de boas-vindas** antes do login e do cadastro: a logo da tela de carregamento ganha vida (a moeda gira) e abre a tela com "Criar conta grátis" e "Já tenho conta" (item 41).
- **Preparação da 1.0.0**: textos legais revisados (a nuvem no navegador e no Android) e as notas da versão em `docs/versoes/` (item 40).
- **Correções do teste simulado com pessoas**: valores como `1.250,00` (antes viravam R$ 1,25), a despesa como tipo padrão, "Continuar conectado" na web e no Android (abre até sem internet), o cadastro já entra no app e o "Preencher as que faltam" da importação (item 39).
- **Excluir a conta pelo app** (LGPD), com uma função nova na nuvem, já aplicada no projeto (item 38).
- **Ajuda e sugestões** no app, o e-mail do projeto (contato.gerenciadorfinancas@gmail.com) e o guia para quem vai testar (item 37).
- **Revisão do site**: mais leve, com prévia ao compartilhar o link, mapa do site e página 404 própria (item 36).
- **Privacidade e termos de uso** no site, e a seção Equipe (só com autorização, pelo formulário das Issues) (item 35).
- **Versões publicadas pelo GitHub**: uma tag `vX.Y.Z` gera o instalador do Windows e o APK e publica o Release. O site mostra os downloads (item 34).
- **Site oficial** na raiz do GitHub Pages. O app web mudou para `.../app/` (item 33).
- **Logo nova**: o F de Finanças com a moeda de R$ 1. Os ícones saem de `assets/logo.svg` (item 31).
- **Visual novo**: azul-petróleo, modo escuro, "esconder valores" e "mostrar senha". A fonte agora é a Inter, e por isso é preciso rodar `npm install` (item 30).
- **Atualizações de segurança**: Electron 45 e React Router 7. O Electron passou a ser baixado na primeira vez que o app abre (item 29).
- **Revisão da Fase 2** (item 32): o código das telas ficou 78% menor, e entraram a arquitetura, o manual da equipe e este README reorganizado.

---

## 🎯 Principais Funcionalidades

- Cadastro e autenticação de usuários
- Registro de receitas e despesas
- Gerenciamento de bancos/contas (criar, editar, desativar e excluir)
- Categorias padrão e categorias próprias
- Visualização de extrato com filtros, período e busca
- Edição de transações
- Geração de gráficos financeiros interativos
- Importação de dados via CSV
- Exportação de relatórios em PDF e CSV
- Backup e restauração dos dados pela tela
- Armazenamento local criptografado (offline)
- Sincronização entre computador, web e celular
- Modo claro e escuro, e botão para esconder os valores
- Botão de mostrar senha no login e no cadastro

---

## 🚀 Tecnologias Utilizadas

O sistema foi construído com uma arquitetura moderna baseada em tecnologias web aplicadas ao ambiente desktop:

### 🖥 Desktop e Backend
- **Electron** – Empacotamento da aplicação como software desktop
- **Sequelize** – ORM para manipulação do banco de dados
- **SQLite com criptografia** ([better-sqlite3-multiple-ciphers](https://github.com/m4heshd/better-sqlite3-multiple-ciphers)) – Banco de dados local, criptografado
- **Supabase** (PostgreSQL, login e API) – Nuvem da sincronização entre computadores

### 🎨 Frontend
- **React** – Construção da interface
- **Material UI (MUI)** – Componentes visuais e ícones, com tema próprio (claro e escuro)
- **Inter** – Fonte das telas, embutida no app (funciona sem internet)
- **React Router** – Gerenciamento de rotas
- **Capacitor** – App Android (a versão web dentro de um app)

### 📊 Visualização e Relatórios
- **Recharts** – Geração de gráficos interativos
- **jsPDF** – Geração de relatórios em PDF
- **html2canvas** – Captura de elementos da interface
- **PapaParse** – Leitura e importação de arquivos CSV

### 📦 Build e Empacotamento
- **Parcel** – Bundler da aplicação
- **electron-builder** – Instalador do Windows
- **electron-updater** – Atualização automática pelos Releases do GitHub

### 🧪 Qualidade
- **Vitest** – Testes automatizados
- **Playwright** – Teste de interface (abre o app e o usa sozinho)
- **axe-core** – Auditoria de acessibilidade das telas
- **PGlite** – PostgreSQL embutido, para testar o banco na nuvem sem conta no Supabase

---

## 🧪 Testes

Os testes ficam na pasta [`tests/`](./tests) e verificam as regras do back-end (usuários, bancos, categorias, transações, importação e migrações do banco), do core compartilhado (validação, saldos e gráficos) e da ligação das telas com o back-end (serviços e `preload.js`), além do banco na nuvem (esquema, regras de acesso e sincronização, num PostgreSQL embutido). Eles usam um banco SQLite temporário em memória, então **não alteram o seu `finance.sqlite`**.

| Comando | O que faz |
|---|---|
| `npm test` | Executa todos os testes uma vez |
| `npm run test:watch` | Executa os testes e repete automaticamente a cada alteração no código |
| `npm run test:e2e` | Teste de interface: faz os builds (desktop, web e site), abre o app e o usa sozinho |
| `npm run build:web` | Gera a versão web em `dist-web/` |
| `npm run build:pages` | Gera o site oficial e a versão web juntos, em `dist-pages/` (o que vai para o GitHub Pages) |
| `npm run dev-web` | Versão web com recarga automática, em http://localhost:1235 |
| `npm run test:pacote` | Gera o instalador e testa o app empacotado, sem instalar |

O resultado esperado do `npm test` é **911 testes aprovados**.

**Sobre as "falhas esperadas":** um bug conhecido pode ser documentado como um teste marcado com `it.fails`. Ele falha de propósito e aparece como *expected fail* no resultado, o que é normal. Quando o bug for corrigido, o teste vai acusar erro: basta trocar `it.fails(` por `it(` naquele teste. Hoje não há nenhum: todos os bugs registrados assim na auditoria já foram corrigidos.

**Rode os testes sempre por `npm test` ou `npm run test:watch`, e não com `npx vitest`.** No Windows, quando o terminal está numa pasta com a letra do disco minúscula (`d:\...`, como pode acontecer no terminal do VS Code), o Vitest carrega duas cópias de si mesmo e **todos** os arquivos falham com `Vitest failed to find the runner` ou `Cannot read properties of undefined (reading 'config')`, com o resultado `no tests`. É um bug conhecido do Vitest 4 e 5 ([vitest-dev/vitest#11872](https://github.com/vitest-dev/vitest/issues/11872)). Os scripts do `npm` iniciam o Vitest por [`scripts/vitest.mjs`](./scripts/vitest.mjs), que corrige o caminho antes. Argumentos continuam funcionando: `npm test -- tests/core` roda só aquela pasta.

### Teste de interface (`npm run test:e2e`)

O roteiro [`tests/e2e/app.e2e.js`](./tests/e2e/app.e2e.js) usa o [Playwright](https://playwright.dev) para abrir o aplicativo Electron e usá-lo como uma pessoa: faz login, cria, edita, marca como pendente e exclui transações, filtra o extrato por banco e por categoria, confere os saldos em "Meus Bancos", abre os três gráficos e importa um CSV com conciliação. Confere também o isolamento: uma segunda pessoa não vê os dados da primeira, nem pedindo-os pela API das telas, não consegue editar nem excluir uma transação dela sabendo o ID, e após o "Sair" o processo principal recusa responder. Depois, cadastra um usuário e um banco a partir de um banco de dados vazio. Cria, renomeia e exclui uma categoria própria (movendo a transação dela), busca e filtra por período no extrato, edita um banco e exclui outro (movendo as transações). Confere as proteções do Electron (janelas novas e navegação externa bloqueadas, CSP contra código injetado, permissões negadas, sem DevTools no app compilado, uma instância só). Confere que o banco antigo foi criptografado na primeira abertura (com as cópias de segurança), que o banco novo já nasce criptografado e que, sem a chave, o arquivo não abre. Faz um backup, muda os dados e restaura, conferindo que tudo volta como estava (e que um arquivo inválido é recusado). Exporta o extrato em PDF e CSV e confere os arquivos baixados: período, todas as transações em várias páginas, aspas e fórmulas. Reimporta o CSV exportado (nada é duplicado) e importa um CSV no formato dos bancos, salvo como o Excel salva. Confere o login pelo teclado, as cores do gráfico de pizza e as datas do PDF dos gráficos. No cenário **nuvem** ([`tests/e2e/cloud-scenario.js`](./tests/e2e/cloud-scenario.js)), dois computadores sincronizam por um Supabase falso: criar a conta da nuvem (senha fraca recusada), o login guardado criptografado, a tela numa janela estreita, entrar no segundo computador juntando os dados, sincronizar, trocar a senha, desconectar e, ao reabrir o primeiro, receber sozinho o que o segundo lançou. No cenário **web** ([`tests/e2e/web-scenario.js`](./tests/e2e/web-scenario.js)), abre a versão web num navegador: cadastro, login, a conta do desktop vista na web, lançar e sincronizar, celulares de 320, 375 e 414 px simulados (seis telas sem rolagem para os lados, a barra inferior, o "+", tocar, deslizar para excluir e o "⋮"), o celular deitado e o tablet, e "Sair" apagando os dados do navegador. Também confere o "mostrar senha", o "esconder valores" e as telas principais no modo escuro. Por fim, abre as telas do desktop sem o Electron, como num navegador, e confere que aparece a tela "Abra pelo aplicativo". Em cada tela capturada, roda a auditoria de acessibilidade do **axe-core** (o relatório fica em `tests/e2e/output/acessibilidade.json`).

- Usa **bancos de dados temporários**: nunca toca nos seus dados em `%APPDATA%`.
- A janela do aplicativo **aparece na tela** durante o teste (cerca de 1 minuto). Não use o mouse nem o teclado nesse tempo.
- O resultado esperado termina com **`229 verificações ok, 0 falha(s)`**. Se aparecer também "N aviso(s)", é porque alguma captura de tela não pôde ser feita (por exemplo, a janela ficou coberta); os avisos não contam como falha.
- Capturas de tela de cada passo ficam em `tests/e2e/output/` (ignorada pelo Git).

### Teste no Android (só no GitHub)

A cada pull request e a cada mudança na `main`, o GitHub gera o APK e abre o app num emulador Android ([`tests/android/smoke.mjs`](./tests/android/smoke.mjs)): login, cadastro, o botão "voltar" e nenhum erro de JavaScript. Ele procura textos das telas: **ao mudar um texto do login ou do cadastro, confira esse arquivo**. Veja [`android/README.md`](./android/README.md).

### Teste do app empacotado (`npm run test:pacote`)

Gera o pacote (`npm run dist`) e abre o executável de `release/win-unpacked`, **sem instalar nada**, com um banco temporário: confere cadastro, login, banco e saldo pela tela, a CSP, o banco criptografado e os Electron Fuses. Use antes de publicar uma versão. O resultado esperado termina com **`9 verificações ok, 0 falha(s)`**.

---

## 📦 Gerando o instalador e publicando uma versão

| Comando | O que faz |
|---|---|
| `npm run dist` | Gera o instalador em `release/` (`Gerenciador-de-Financas-Setup-<versão>.exe`, `latest.yml` e `.blockmap`). **Não publica nada.** |
| `npm run test:pacote` | Gera o pacote e testa o app empacotado, sem instalar. |

**Para publicar uma versão nova**, envie uma tag `vX.Y.Z`. O GitHub gera o instalador do Windows e o APK, publica o Release com o SHA-256 de cada arquivo e atualiza o site. O passo a passo está no [manual da equipe](./docs/operacao.md#3-publicar-uma-versão). O `npm run release`, que publica a partir do próprio computador, continua existindo, mas não gera o APK nem atualiza o site.

**Como o pacote é montado** ([`electron-builder.yml`](./electron-builder.yml)): só entram o `main.js`, o `preload.js`, o `dist/`, o back-end (`src/server`, `src/core`, `src/desktop`) e as `dependencies`. O binário do banco vai fora do `app.asar`, e nada é recompilado (`npmRebuild: false`). Os **Electron Fuses** desligam no executável o modo Node (`ELECTRON_RUN_AS_NODE`), o `NODE_OPTIONS` e o `--inspect`, e ligam a verificação de integridade do `app.asar`: um app instalado com arquivos alterados não abre.

---

## 💾 Alterando o banco de dados

A estrutura do banco é mantida por **migrações**: arquivos numerados em [`src/server/database/migrations/`](./src/server/database/migrations), aplicados em ordem e **uma única vez** em cada banco. O registro do que já foi aplicado fica na tabela `schema_migrations`.

> ⚠️ **Mudar um modelo em `src/server/models` não altera mais o banco.** O antigo `sequelize.sync({ alter: true })` foi removido, porque podia recriar tabelas e perder dados a cada atualização.

**Para acrescentar ou mudar uma tabela ou coluna:**

1. Crie um arquivo com o próximo número, por exemplo `0008-adiciona-observacao.js`:
   ```js
   const { DataTypes } = require('sequelize');

   module.exports = {
     name: '0008-adiciona-observacao',
     async up({ queryInterface, transaction }) {
       await queryInterface.addColumn('transactions', 'notes', { type: DataTypes.STRING }, { transaction });
     }
   };
   ```
2. Adicione-o **ao final** da lista em [`migrations/index.js`](./src/server/database/migrations/index.js).
3. Passe **`{ transaction }` em todas as chamadas** ao banco dentro de `up`. Assim, se algo falhar, nada da migração fica gravado.
4. Atualize o modelo correspondente em `src/server/models`.
5. Rode `npm test`: um teste compara os modelos com as tabelas criadas pelas migrações e acusa qualquer diferença.

**Regras:**
- **Nunca altere uma migração já enviada ao repositório.** Bancos que já a aplicaram não vão rodá-la de novo. Crie uma nova.
- Antes de aplicar migrações num banco com dados, o app faz um backup em `%APPDATA%\gerencia-financas\data\backups` e mantém os 5 mais recentes.
- Se o banco tiver sido atualizado por uma versão mais nova do app, uma versão antiga se recusa a abri-lo, para não estragá-lo.

---

## 📚 Documentação

| Documento | Para quem | O que tem |
|---|---|---|
| [Manual de Uso](./usage.md) | quem usa o app | todas as telas e funções, no computador, na web e no celular |
| [Guia de Instalação](./install.md) | quem desenvolve | instalar, rodar, testar e gerar as versões |
| [Arquitetura](./docs/arquitetura.md) | quem desenvolve | como o projeto está organizado e por quê |
| [Manual da equipe](./docs/operacao.md) | quem administra | segredos, publicação de versões, nuvem, backups e o que fazer quando algo dá errado |
| [Histórico de mudanças](./docs/historico-de-mudancas.md) | quem desenvolve | cada mudança, na ordem, com o que ela exige |
| [Guia para quem vai testar](./docs/roteiro-de-testes.md) | quem testa a versão de teste | como instalar, o que experimentar e como contar o que achou |
| [Banco na nuvem](./supabase/README.md) | quem desenvolve ou administra | tabelas, regras de acesso, sincronização, contas e backup |
| [App Android](./android/README.md) | quem desenvolve ou administra | gerar o APK, instalar e a chave da equipe |

---

## 📌 Requisitos

- Node.js **22.12 ou superior** (exigido pelo Vitest)
- npm
- Git

---

## 📎 Observações

- O app funciona sem internet: os dados ficam no aparelho. No computador, ficam em `%APPDATA%\gerencia-financas\data\finance.sqlite`, criptografados.
- A sincronização com a nuvem é opcional e usa o plano grátis do Supabase. Veja o [Manual de Uso](./usage.md), seção 12.

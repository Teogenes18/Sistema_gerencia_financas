# Sistema de Gerenciamento de Finanças 💰

O **Sistema de Gerenciamento de Finanças** é uma aplicação desktop desenvolvida para auxiliar no controle de receitas e despesas de forma prática e intuitiva.  

O sistema permite o gerenciamento completo de transações financeiras, geração de gráficos dinâmicos e exportação de relatórios em múltiplos formatos.

---

## ⚠️ Atualizou o projeto? Leia isto primeiro

Mudanças recentes exigem alguns passos de quem já tinha o projeto instalado:

1. **Node.js 22.12 ou mais recente é obrigatório.** Versões anteriores não executam os testes. Verifique com `node -v` e, se necessário, instale a versão LTS em [nodejs.org](https://nodejs.org).
2. **Reinstale as dependências** depois de baixar as alterações (`git pull`). Pacotes não utilizados foram removidos e o Vitest foi adicionado:
   ```bash
   npm install
   ```
3. **Rode os testes antes de enviar alterações:**
   ```bash
   npm test
   ```
   O resultado esperado é **103 testes aprovados e 6 falhas esperadas** (veja [Testes](#-testes)).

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

   **Para quem desenvolve:** acrescentar ou mudar um campo em `src/server/models` **não altera mais o banco sozinho**. É preciso criar uma migração. Veja [Alterando o banco de dados](#-alterando-o-banco-de-dados).
6. **Valores em dinheiro agora ficam em centavos no banco.** Na primeira abertura, os valores existentes são convertidos automaticamente (com backup antes). Nada muda na tela.

   **Para quem desenvolve:** as colunas passaram a ser `transactions.amountCents` e `banks.balanceCents` (inteiros; R$ 45,90 = `4590`). As telas continuam enviando e recebendo **reais** (`amount`, `balance`); a conversão é feita só nos controllers, com `toCents` e `fromCents` de [`src/server/money.js`](./src/server/money.js). Nunca grave reais direto nessas colunas.

---

## 🎯 Principais Funcionalidades

- Cadastro e autenticação de usuários
- Registro de receitas e despesas
- Gerenciamento de bancos/contas
- Visualização de extrato com filtros
- Edição de transações
- Geração de gráficos financeiros interativos
- Importação de dados via CSV
- Exportação de relatórios em PDF e CSV
- Armazenamento local seguro (offline)

---

## 🚀 Tecnologias Utilizadas

O sistema foi construído com uma arquitetura moderna baseada em tecnologias web aplicadas ao ambiente desktop:

### 🖥 Desktop e Backend
- **Electron** – Empacotamento da aplicação como software desktop
- **Sequelize** – ORM para manipulação do banco de dados
- **SQLite3** – Banco de dados local

### 🎨 Frontend
- **React** – Construção da interface
- **React Router DOM** – Gerenciamento de rotas

### 📊 Visualização e Relatórios
- **Recharts** – Geração de gráficos interativos
- **jsPDF** – Geração de relatórios em PDF
- **html2canvas** – Captura de elementos da interface
- **PapaParse** – Leitura e importação de arquivos CSV

### 📦 Build e Empacotamento
- **Parcel** – Bundler da aplicação

### 🧪 Qualidade
- **Vitest** – Testes automatizados

---

## 🧪 Testes

Os testes ficam na pasta [`tests/`](./tests) e verificam as regras do back-end (usuários, bancos, categorias, transações e importação). Eles usam um banco SQLite temporário em memória, então **não alteram o seu `finance.sqlite`**.

| Comando | O que faz |
|---|---|
| `npm test` | Executa todos os testes uma vez |
| `npm run test:watch` | Executa os testes e repete automaticamente a cada alteração no código |
| `npm run test:e2e` | Teste de interface: faz o build, abre o app e o usa sozinho |

**Sobre as "falhas esperadas":** alguns bugs conhecidos estão documentados como testes marcados com `it.fails`. Eles falham de propósito e aparecem como *expected fail* no resultado, o que é normal. Quando um desses bugs for corrigido, o teste correspondente vai acusar erro: basta trocar `it.fails(` por `it(` naquele teste.

### Teste de interface (`npm run test:e2e`)

O roteiro [`tests/e2e/app.e2e.js`](./tests/e2e/app.e2e.js) usa o [Playwright](https://playwright.dev) para abrir o aplicativo Electron e usá-lo como uma pessoa: faz login, cria, edita, marca como pendente e exclui transações, filtra o extrato, confere os saldos em "Meus Bancos" e abre os três gráficos. Também cadastra um usuário e um banco a partir de um banco de dados vazio.

- Usa **bancos de dados temporários**: nunca toca nos seus dados em `%APPDATA%`.
- A janela do aplicativo **aparece na tela** durante o teste (cerca de 1 minuto). Não use o mouse nem o teclado nesse tempo.
- O resultado esperado termina com **`39 verificações ok, 0 falha(s)`**.
- Capturas de tela de cada passo ficam em `tests/e2e/output/` (ignorada pelo Git).
- O aviso `⚠️ Bug conhecido: logo do cabeçalho não carrega` é esperado até esse bug ser corrigido.

---

## 💾 Alterando o banco de dados

A estrutura do banco é mantida por **migrações**: arquivos numerados em [`src/server/database/migrations/`](./src/server/database/migrations), aplicados em ordem e **uma única vez** em cada banco. O registro do que já foi aplicado fica na tabela `schema_migrations`.

> ⚠️ **Mudar um modelo em `src/server/models` não altera mais o banco.** O antigo `sequelize.sync({ alter: true })` foi removido, porque podia recriar tabelas e perder dados a cada atualização.

**Para acrescentar ou mudar uma tabela ou coluna:**

1. Crie um arquivo com o próximo número, por exemplo `0003-adiciona-observacao.js`:
   ```js
   const { DataTypes } = require('sequelize');

   module.exports = {
     name: '0003-adiciona-observacao',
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

A documentação do projeto está dividida nos seguintes arquivos:

- [Guia de Instalação e Configuração](./install.md)
- [Manual de Uso do Sistema](./usage.md)

Consulte esses documentos para instruções detalhadas sobre instalação e utilização do sistema.

---

## 📌 Requisitos

- Node.js **22.12 ou superior** (exigido pelo Vitest)
- npm
- Git

---

## 📎 Observações

- O sistema funciona de forma offline.
- Os dados são armazenados localmente, em `%APPDATA%\gerencia-financas\data\finance.sqlite`.

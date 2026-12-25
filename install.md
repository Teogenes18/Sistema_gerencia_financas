# Guia de Instalação e Configuração ⚙️

Este documento descreve detalhadamente os passos necessários para instalar, configurar e executar o **Sistema de Gerenciamento de Finanças** em ambiente local.

---

# 1. Requisitos do Sistema

Antes de iniciar a instalação, certifique-se de que possui os seguintes softwares instalados:

- **Git** – Para clonar o repositório  
- **Node.js (versão 22.12 ou superior)** – Ambiente de execução JavaScript. Versões anteriores não executam os testes (Vitest).  
- **npm** – Gerenciador de pacotes (já incluso no Node.js)

Para verificar se o Node está instalado corretamente:

```bash
node -v
npm -v
```

---

# 2. Clonando o Projeto

No terminal, execute:

```bash
git clone https://github.com/Teogenes18/Sistema_gerencia_financas.git
cd Sistema_gerencia_financas
```

Esse processo fará o download do repositório e acessará a pasta do projeto.

---

# 3. Instalação das Dependências

## 3.1 Instalação Completa (Recomendado)

```bash
npm install
```

Este comando instala todas as dependências declaradas no arquivo `package.json`, incluindo:

### Backend / Desktop
- **Electron** – Execução da aplicação como software desktop  
- **Sequelize** – ORM para manipulação do banco de dados  
- **better-sqlite3-multiple-ciphers** – Banco de dados local (SQLite) com criptografia  
- **@supabase/supabase-js** – Conexão com a nuvem da sincronização  

### Frontend
- **React / ReactDOM** – Construção da interface  
- **React Router** – Gerenciamento de rotas  
- **Material UI (MUI)** – Componentes visuais e ícones  
- **@fontsource/inter** – Fonte Inter, embutida no app  

### Build e Empacotamento
- **Parcel** – Bundler da aplicação  
- **parcel-reporter-static-files-copy** – Plugin para arquivos estáticos  
- **electron-builder** – Gera o instalador do Windows (executado pelo `npx`, não fica instalado no projeto)  
- **electron-updater** – Atualização automática do app instalado (Releases do GitHub)  

### Celular
- **Capacitor** – App Android (a versão web dentro de um app; o APK é gerado no GitHub)  

### Qualidade
- **Vitest** – Testes automatizados  
- **Playwright** e **axe-core** – Teste de interface e auditoria de acessibilidade  
- **PGlite** – PostgreSQL embutido, para testar o banco na nuvem sem conta no Supabase  

### Funcionalidades Extras
- **Recharts** – Criação de gráficos financeiros  
- **jsPDF** – Geração de relatórios em PDF  
- **html2canvas** – Captura de elementos da interface  
- **PapaParse** – Leitura e importação de arquivos CSV  

---

# 4. Módulos Nativos

**Não é preciso recompilar nada.** O banco de dados usa o `better-sqlite3-multiple-ciphers`, que já traz o binário pronto para Windows, macOS e Linux, no formato que serve tanto para o Node (testes) quanto para o Electron (aplicativo). Não é preciso Visual Studio nem Python.

Versões anteriores do projeto exigiam `npx electron-rebuild -f -w sqlite3`. Esse passo não existe mais: o `sqlite3` e o `electron-rebuild` saíram do projeto.

O arquivo `.npmrc` e a pasta `scripts/node-gyp-prebuilt` fazem parte da instalação; não os apague. Eles contornam um bug do npm ([npm/cli#9837](https://github.com/npm/cli/issues/9837)) que, sem eles, tentaria compilar o banco de dados a partir do código-fonte e faria o `npm install` falhar no Windows.

---

# 5. Dependências

**Não instale pacotes avulsos para "consertar" a instalação**: o `npm install` instala tudo o que está no `package.json`, nas versões do `package-lock.json`. Se algo der errado, apague a pasta `node_modules` e rode `npm install` de novo.

Para **acrescentar** uma biblioteca ao projeto:

- **Usada pelas telas** (React, MUI, gráficos, PDF, CSV...): `npm install --save-dev <pacote>`. Ela vai compilada no `dist` pelo Parcel e não precisa ir no instalador.
- **Usada pelo processo principal** (`main.js`, `src/server`, `src/desktop`): `npm install <pacote>`. Ela vai no instalador. Hoje são só quatro: `sequelize`, `bcryptjs`, `better-sqlite3-multiple-ciphers` e `electron-updater`.
- **Não instale o `electron-builder` no projeto** (ele roda pelo `npx`; veja a seção 6.5) nem outro pacote que traga o `node-gyp`: isso faria o `npm install` voltar a falhar no Windows. Um teste acusa.

---

# 6. Execução da Aplicação

## 6.1 Gerar o Build do Frontend

```bash
npm run build
```

Compila a aplicação React utilizando o Parcel e grava a política de segurança de conteúdo (CSP) no `dist/index.html`.

## 6.2 Iniciar o Sistema

```bash
npm start
```

Este comando compila e abre a aplicação desktop, como ela vai para quem usa: **sem as ferramentas de desenvolvimento (DevTools) nem o menu padrão**.

**Na primeira vez, o Electron é baixado** (cerca de 160 MB, que ocupam 360 MB depois de instalado): desde o Electron 45, o `npm install` não o baixa mais. Ele fica em `node_modules/electron/dist`. Se o disco C: estiver com pouco espaço, aponte a pasta de download para outro disco antes de abrir o app, por exemplo no PowerShell:

```powershell
$env:electron_config_cache = "D:\cache-electron"
npm start
```

Para desenvolver, use `npm run dev`: abre o app com recarga automática e com as DevTools.

## 6.3 Executar os Testes

```bash
npm test
```

Executa os testes automatizados da pasta `tests/`. Eles usam um banco temporário em memória e **não alteram o arquivo `finance.sqlite`**.

O resultado esperado é **911 testes aprovados**.

Para repetir os testes automaticamente a cada alteração no código:

```bash
npm run test:watch
```

> **Rode `npm test` antes de enviar qualquer alteração ao repositório.**

## 6.4 Executar o Teste de Interface

```bash
npm run test:e2e
```

Faz o build, abre o aplicativo e o usa sozinho (login, transações, categorias, filtros e busca, bancos, gráficos, backup, exportação e importação), com bancos de dados temporários. A janela aparece na tela por cerca de 1 minuto; não use o mouse nem o teclado nesse tempo. O resultado esperado termina com **`221 verificações ok, 0 falha(s)`**, e as capturas de tela ficam em `tests/e2e/output/`.

## 6.5 Gerar o Instalador

```bash
npm run dist
```

Gera `release/Gerenciador-de-Financas-Setup-<versão>.exe`. Não é preciso Visual Studio nem nenhuma ferramenta extra: na primeira vez, o `npx` baixa o `electron-builder` (versão fixa no `package.json`), e ele baixa o que precisa: no total, algumas centenas de MB, no cache do npm e em `%LOCALAPPDATA%\electron-builder` e `%LOCALAPPDATA%\electron`. Para testar o app empacotado sem instalar: `npm run test:pacote`. Para publicar uma versão, veja a seção "Gerando o instalador e publicando uma versão" do README.

O instalador não é assinado: ao abri-lo, o Windows mostra o aviso do SmartScreen. Clique em **Mais informações** e em **Executar assim mesmo**.

## 6.6 Versão Web

```bash
npm run dev-web      # para desenvolver: http://localhost:1235, com recarga automática
npm run build:web    # gera o site em dist-web/
```

A versão web usa a conta da nuvem (veja o [Manual de Uso](./usage.md), seção 13). Ela é publicada sozinha no GitHub Pages, em `app/`, junto com o site oficial, a cada mudança na `main`: veja o [manual da equipe](./docs/operacao.md#3-publicar-uma-versão).

## 6.7 Site Oficial

O site fica em [`site/`](./site): só HTML e CSS, sem scripts, com as cores do app. São três páginas: a inicial, a de privacidade e a de termos. A Equipe e o contato vêm de `site/equipe.json` e `site/projeto.json`. A página 404 (`site/404.html`) é gerada à parte, com o endereço completo. A imagem de compartilhamento e o mapa do site ficam em `site/static/` e vão para o site com o mesmo nome.

```bash
npm run build:site    # gera o site em dist-pages/
npm run build:pages   # o site e, em dist-pages/app/, a versão web: o que vai para o GitHub Pages
```

Para ver no computador, abra `dist-pages/index.html` no navegador. As imagens de `site/img/` são capturas reais do app, tiradas das telas do teste de interface.

## 6.8 App Android

**Não é preciso instalar nada:** o GitHub gera e testa o APK a cada pull request. Como baixar, instalar no celular e gerar no próprio computador (com o Android Studio): [`android/README.md`](./android/README.md).

## 6.9 Nuvem nos Testes e no Desenvolvimento

**Ninguém precisa de conta no Supabase para desenvolver nem para rodar os testes**: eles usam um PostgreSQL embutido e um Supabase falso. Variáveis de ambiente úteis:

| Variável | Para quê |
|---|---|
| `FINANCE_DISABLE_CLOUD=1` | abre o app do computador sem a sincronização |
| `FINANCE_CLOUD_URL` e `FINANCE_CLOUD_KEY` | usa outro projeto do Supabase (por exemplo, um de testes) no lugar do oficial |
| `electron_config_cache` | pasta onde o Electron é baixado na primeira vez (útil com pouco espaço no disco C:) |

---

# 7. Reset do Banco de Dados (Opcional)

O banco de dados fica na pasta de dados do usuário, **fora da pasta do projeto**:

```
%APPDATA%\gerencia-financas\data\finance.sqlite
```

> ⚠️ **Excluir o banco apaga todos os usuários, bancos e transações.** Se quiser guardar os dados, copie a pasta `data` para outro lugar antes.

Caso seja necessário reiniciar os dados do sistema:

1. Feche o aplicativo.
2. Abra a pasta colando `%APPDATA%\gerencia-financas\data` na barra de endereços do Explorador de Arquivos.
3. Exclua os arquivos `finance.sqlite`, `finance.sqlite-wal` e `finance.sqlite-shm` (os dois últimos podem não existir).
4. Se houver um `finance.sqlite` antigo na raiz do projeto, exclua-o também. Caso contrário, ele será copiado de novo para o novo local na próxima execução.
5. Execute novamente:

```bash
npm start
```

As migrações recriarão automaticamente todas as tabelas e as categorias padrão.

## Restaurando um backup

**Para o dia a dia, use a tela "Backup"** do aplicativo, ao lado de "Sair". Ela salva e restaura os dados da conta conectada, sem mexer nas outras contas do computador.

As instruções abaixo são para as **cópias automáticas do banco inteiro**, ou seja, de todas as contas. O aplicativo as faz em `%APPDATA%\gerencia-financas\data\backups`:
- antes de atualizar a estrutura de um banco com dados: `finance-antes-migracao-*.sqlite`;
- antes de restaurar um backup pela tela: `finance-antes-restaurar-*.sqlite`.

As 5 mais recentes de cada tipo são mantidas. Use estas cópias para desfazer uma restauração ou uma atualização.

Para voltar a uma dessas cópias:

1. Feche o aplicativo.
2. Na pasta `data`, guarde o `finance.sqlite` atual em outro lugar, caso precise dele, e exclua `finance.sqlite-wal` e `finance.sqlite-shm`, se existirem.
3. Copie o backup desejado da pasta `backups` para a pasta `data` e renomeie-o para `finance.sqlite`.
4. Abra o aplicativo. As atualizações de estrutura serão aplicadas novamente sobre o backup.

## Banco de dados em versões anteriores

Até esta versão, o banco ficava em `finance.sqlite`, na raiz do projeto. Na primeira execução da nova versão, esse arquivo é **copiado automaticamente** para a pasta de dados do usuário. O original é mantido intacto, e um banco que já exista no novo local nunca é sobrescrito.

---

# 8. Solução de Problemas

### `npm install` falha com "gyp ERR!" ou "Could not find any Visual Studio installation"

O npm está tentando compilar o banco de dados, o que não deveria acontecer. Confira se o arquivo `.npmrc` (com `install-links=true`) e a pasta `scripts/node-gyp-prebuilt` existem no projeto e se o `package.json` está atualizado (`git pull`). Depois apague a pasta `node_modules` e rode `npm install` de novo.

### Os dados não abrem: "Não foi possível abrir os dados protegidos"

O banco de dados é criptografado com uma chave guardada em `%APPDATA%\gerencia-financas\data\chave.bin` e protegida pela conta do Windows. Essa mensagem aparece quando a chave não pode ser lida (a conta do Windows foi recriada, ou os arquivos vieram de outro computador) ou não é a que protege o banco.

**Nada é apagado.** Para recuperar os dados a partir de um backup feito pela tela "Backup":

1. Feche o aplicativo.
2. Na pasta `data`, mova `finance.sqlite` e `chave.bin` para outro lugar (não os apague: se a conta original do Windows voltar, eles ainda abrem nela).
3. Abra o aplicativo, cadastre-se e use **Backup** > **Escolher arquivo de backup**.

Sem um backup e sem a conta do Windows original, não há como abrir o banco: é justamente o que a criptografia garante.

### Todos os testes falham com "Vitest failed to find the runner"

Isso acontece quando o Vitest é chamado direto (`npx vitest`) num terminal em que a letra do disco aparece minúscula (`d:\...`, como pode acontecer no terminal do VS Code). Nesse caso ele carrega duas cópias de si mesmo e nenhum teste roda (resultado `no tests`, às vezes com `Cannot read properties of undefined (reading 'config')`). É um bug conhecido do Vitest 4 e 5: [vitest-dev/vitest#11872](https://github.com/vitest-dev/vitest/issues/11872).

Use sempre os scripts do projeto, que já corrigem o caminho por meio de `scripts/vitest.mjs`:

```bash
npm test
npm run test:watch
npm test -- tests/core   # só uma pasta ou arquivo
```

Se o erro aparecer mesmo assim, confira se o `package.json` está atualizado: os scripts `test` e `test:watch` devem chamar `node scripts/vitest.mjs`.

---

# 9. Observações Finais

- Antes de `npm install`, confira se o `package.json` e o `package-lock.json` estão atualizados (`git pull`).
- `npm start` já compila as telas (`npm run build`) antes de abrir o aplicativo.
- Use a versão LTS do Node.js (22.12 ou mais recente).
- O modo de uso do aplicativo está no [Manual de Uso](./usage.md).

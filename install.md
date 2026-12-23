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
- **sqlite3** – Banco de dados local  

### Frontend
- **React / ReactDOM** – Construção da interface  
- **React Router DOM** – Gerenciamento de rotas  
- **Material UI (MUI)** – Componentes visuais e ícones  

### Build e Empacotamento
- **Parcel** – Bundler da aplicação  
- **parcel-reporter-static-files-copy** – Plugin para arquivos estáticos  

### Qualidade
- **Vitest** – Testes automatizados  

### Funcionalidades Extras
- **Recharts** – Criação de gráficos financeiros  
- **jsPDF** – Geração de relatórios em PDF  
- **html2canvas** – Captura de elementos da interface  
- **PapaParse** – Leitura e importação de arquivos CSV  

---

# 4. Recompilação de Módulos Nativos (Obrigatório)

Como o projeto utiliza `sqlite3` com Electron, é necessário recompilar o módulo para a arquitetura da sua máquina:

```bash
npx electron-rebuild -f -w sqlite3
```

Este comando evita erros relacionados a incompatibilidade binária do SQLite com o Electron.

---

# 5. Instalação Manual de Dependências (Caso Necessário)

Caso alguma biblioteca não seja instalada corretamente, utilize os comandos abaixo.

## React e Roteamento

```bash
npm install react react-dom
npm install react-router-dom
```

## Parcel (Build)

```bash
npm install --save-dev parcel
npm install --save-dev parcel-reporter-static-files-copy
```

## Interface e Ícones (Material UI)

```bash
npm install @mui/material @mui/icons-material @emotion/react @emotion/styled
```

## Gráficos e Exportação de PDF

```bash
npm install recharts jspdf jspdf-autotable html2canvas
```

## Importação de CSV

```bash
npm install papaparse
```

---

# 6. Execução da Aplicação

## 6.1 Gerar o Build do Frontend

```bash
npm run build
```

Compila a aplicação React utilizando o Parcel.

## 6.2 Iniciar o Sistema

```bash
npm start
```

Este comando inicia o Electron e abre a aplicação desktop.

## 6.3 Executar os Testes

```bash
npm test
```

Executa os testes automatizados da pasta `tests/`. Eles usam um banco temporário em memória e **não alteram o arquivo `finance.sqlite`**.

O resultado esperado é **422 testes aprovados**.

Para repetir os testes automaticamente a cada alteração no código:

```bash
npm run test:watch
```

> **Rode `npm test` antes de enviar qualquer alteração ao repositório.**

## 6.4 Executar o Teste de Interface

```bash
npm run test:e2e
```

Faz o build, abre o aplicativo e o usa sozinho (login, transações, categorias, filtros e busca, bancos, gráficos, backup, exportação e importação), com bancos de dados temporários. A janela aparece na tela por cerca de 1 minuto; não use o mouse nem o teclado nesse tempo. O resultado esperado termina com **`109 verificações ok, 0 falha(s)`**, e as capturas de tela ficam em `tests/e2e/output/`.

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

### Erro relacionado ao sqlite3

Execute novamente:

```bash
npx electron-rebuild -f -w sqlite3
```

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

- Certifique-se de que o arquivo `package.json` esteja atualizado antes de executar `npm install`.
- Sempre execute o build (`npm run build`) antes de iniciar o Electron.
- Recomenda-se utilizar a versão LTS do Node.js para maior estabilidade.

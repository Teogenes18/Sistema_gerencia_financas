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
   O resultado esperado é **64 testes aprovados e 6 falhas esperadas** (veja [Testes](#-testes)).
4. **O banco de dados mudou de lugar.** Ele não fica mais na pasta do projeto, e sim na pasta de dados do usuário:
   ```
   %APPDATA%\gerencia-financas\data\finance.sqlite
   ```
   (Para abrir a pasta, cole `%APPDATA%\gerencia-financas\data` na barra de endereços do Explorador de Arquivos.)

   **Seus dados não se perdem:** na primeira vez que o app abrir, um `finance.sqlite` que esteja na raiz do projeto é **copiado automaticamente** para o novo local. O arquivo antigo não é apagado nem alterado; depois de conferir que seus dados aparecem no app, você pode excluí-lo. Se já existir um banco no novo local, ele nunca é sobrescrito.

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

**Sobre as "falhas esperadas":** alguns bugs conhecidos estão documentados como testes marcados com `it.fails`. Eles falham de propósito e aparecem como *expected fail* no resultado, o que é normal. Quando um desses bugs for corrigido, o teste correspondente vai acusar erro: basta trocar `it.fails(` por `it(` naquele teste.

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

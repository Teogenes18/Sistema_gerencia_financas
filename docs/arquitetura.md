# Arquitetura do Gerenciador de Finanças

Como o projeto está organizado depois da Fase 2 e por quê. Para instalar e rodar, veja o
[Guia de Instalação](../install.md). Para o histórico de cada mudança, veja o
[histórico](./historico-de-mudancas.md).

---

## 1. A ideia em uma frase

**Cada aparelho tem o próprio banco de dados e funciona sozinho. A nuvem só junta os aparelhos.**

O projeto é *local-first*. O computador, o navegador e o celular guardam os dados no
próprio aparelho, e o app funciona sem internet. Quem conecta uma conta da nuvem tem os
dados sincronizados entre todos os aparelhos. Se a nuvem sair do ar, nada se perde: os
aparelhos continuam funcionando e reenviam tudo depois.

```
   Computador (Electron)        Navegador (web)            Celular (Android)
   telas React                  as mesmas telas            a versão web dentro
   regras do core               as mesmas regras           de um app (Capacitor)
   SQLite criptografado         banco em memória,
   (Sequelize)                  guardado no IndexedDB
          │                            │                            │
          └───────── motor de sincronização (src/core/sync) ────────┘
                                       │
                         Supabase (PostgreSQL + login)
                  Row Level Security, sync_push e sync_pull
```

---

## 2. As pastas

| Pasta | O que tem | Pode depender de |
|---|---|---|
| [`src/core/`](../src/core) | **as regras do app**, em JavaScript puro: validação, saldos, gráficos, extrato, importação, regras de bancos, categorias, transações, contas e backup ([`rules/`](../src/core/rules)), o armazenamento em memória ([`store/`](../src/core/store)) e a sincronização ([`sync/`](../src/core/sync)) | só do próprio core (um teste confere) |
| [`src/server/`](../src/server) | o lado do **computador** que guarda os dados: SQLite pelo Sequelize, migrações, criptografia do banco, sessão e o armazenamento ([`store/sequelizeStore.js`](../src/server/store/sequelizeStore.js)) | Node, Sequelize |
| [`src/desktop/`](../src/desktop) | o resto do processo principal do Electron: segurança, atualização automática e a conta da nuvem | Electron |
| [`main.js`](../main.js) e [`preload.js`](../preload.js) | abrem a janela e ligam as telas ao processo principal (canais de IPC) | Electron |
| [`src/pages/`](../src/pages) e [`src/components/`](../src/components) | as **telas** (React + MUI) | serviços, tema |
| [`src/services/`](../src/services) | o que as telas chamam (`bankService.listBanks()`...) | repositórios |
| [`src/platform/`](../src/platform) e [`src/repositories/`](../src/repositories) | escolhem o "aparelho": no Electron, falam com o processo principal; na web e no Android, usam o core no próprio navegador ([`src/platform/web/`](../src/platform/web)) | core, API do Electron |
| [`src/theme/`](../src/theme) e [`src/context/`](../src/context) | cores (claro e escuro), tema do MUI, preferências do aparelho e a sessão das telas | MUI |
| [`supabase/`](../supabase) | o banco na nuvem: tabelas, regras de acesso e as funções da sincronização | PostgreSQL |
| [`android/`](../android) | o "invólucro" do app Android, gerado pelo Capacitor | Capacitor |
| [`assets/`](../assets) | a logo (SVG) e os ícones gerados dela | — |
| [`site/`](../site) | o site oficial: a página inicial, a Política de Privacidade e os Termos de Uso (HTML e CSS, sem scripts), e os dados da Equipe e do contato (`equipe.json` e `projeto.json`) | — |
| [`scripts/`](../scripts) | utilitários do build: CSP, configuração da web, montagem do GitHub Pages, ícones e o atalho do Vitest | Node, Electron |
| [`tests/`](../tests) | os testes (seção 7) | tudo |

**O caminho de um clique**, por exemplo "salvar transação":

1. **Tela** (`Home.jsx`) → `transactionService.addTransaction(...)`.
2. O **serviço** chama o **repositório** da plataforma.
3. **No computador:** o repositório chama `window.api`, que passa pelo `preload.js` e chega ao processo principal (`main.js`). Lá, o controller chama as **regras do core** com o armazenamento SQLite.
4. **Na web e no Android:** o repositório chama as mesmas **regras do core** direto, no navegador, com o armazenamento em memória guardado no IndexedDB.
5. **Depois:** o motor de sincronização envia a alteração para a nuvem.

Por isso uma regra nova vai **sempre** em `src/core/rules/`, e vale nos três aparelhos.

---

## 3. Os dados no aparelho

- **O que o armazenamento precisa fazer:** as regras não sabem onde os dados ficam. Recebem um *store* com operações simples, descritas em [`src/core/rules/STORE.md`](../src/core/rules/STORE.md). O **teste de contrato** ([`tests/helpers/storeContract.js`](../tests/helpers/storeContract.js)) roda os mesmos casos no SQLite e no armazenamento em memória.
- **Identificadores:**
  - todo registro tem um **UUID** criado pelas regras, e não pelo banco, para dois aparelhos sem internet nunca criarem o mesmo ID;
  - as 8 categorias padrão têm UUIDs fixos, iguais em todo aparelho e na nuvem.
- **Dinheiro em centavos** (inteiros) no banco e nas contas. As telas veem reais.
- **Excluir marca, não apaga** (`deletedAt`): a exclusão precisa chegar aos outros aparelhos.
- **No computador:**
  - o SQLite é **criptografado** (`better-sqlite3-multiple-ciphers`), e a chave fica em `data/chave.bin`, protegida pela conta do Windows (`safeStorage`);
  - a estrutura do banco muda só por **migrações** ([`src/server/database/migrations/`](../src/server/database/migrations)), com backup automático antes.
- **Na web e no Android:**
  - o banco é o armazenamento em memória do core, salvo no **IndexedDB** a cada alteração;
  - na web, "Sair" apaga os dados do navegador, a menos que ainda haja alterações sem enviar.

---

## 4. A sincronização

Explicada em detalhe em [`supabase/README.md`](../supabase/README.md#como-o-aparelho-sincroniza). Em resumo:

- **Cada registro tem três números:**
  - `version`: a versão confirmada pela nuvem;
  - `localRevision`: sobe a cada alteração no aparelho, por um gatilho do SQLite;
  - `syncedRevision`: a última alteração já enviada.

  Um registro está pendente quando `localRevision > syncedRevision`.
- **O motor** ([`src/core/sync/engine.js`](../src/core/sync/engine.js)) faz três passos:
  1. **envia** as pendências (`sync_push`, em lotes);
  2. **recebe** o que mudou desde o último cursor (`sync_pull`), na ordem categorias → bancos → transações;
  3. **guarda** o cursor.
- **Conflitos:**
  - um registro novo entra;
  - **a exclusão vence**;
  - uma versão em dia entra;
  - se a versão está desatualizada, vence a alteração mais recente (no empate, fica a da nuvem).
- **Na nuvem:** quem garante que ninguém vê os dados de outra pessoa é o **Row Level Security** do PostgreSQL, por workspace. A chave *publishable* que vai no app é pública por definição.
- **Reenviar tudo para a nuvem** (`resendAll`) recupera a nuvem a partir dos aparelhos.
- **Quando sincroniza:** no computador, sozinho ao entrar, 5 s depois de cada alteração e a cada 5 minutos. A conta da nuvem do computador fica no processo principal ([`src/desktop/cloud.js`](../src/desktop/cloud.js)): as telas nunca recebem os tokens.

---

## 5. Segurança

| Onde | Proteção |
|---|---|
| Computador | banco criptografado; sessão no processo principal (as telas não informam quem é o usuário); *sandbox*, CSP e permissões negadas no Electron; canais de IPC só pelo `handle(...)`, que confere a origem; Electron Fuses no executável |
| Web | CSP no HTML, que só deixa conectar ao projeto do Supabase; com "Continuar conectado" (marcada por padrão), o login fica guardado no `localStorage` do aparelho e o app abre até sem internet; desmarcada, o login vale só enquanto a página está aberta |
| Android | sem backup do Android (os dados não vão para o Google); só a permissão de internet; depuração do WebView desligada |
| Nuvem | Row Level Security em todas as tabelas (um teste reprova se faltar); ninguém apaga linhas de verdade; backup diário criptografado |
| Repositório | nenhum segredo no código (um teste procura a chave `sb_secret_`, a senha e o endereço do banco); os segredos ficam no GitHub ([manual da equipe](./operacao.md#1-segredos)) |

---

## 6. As telas e o visual

- **Abertura:** enquanto o app confere o login guardado, aparece a [`SplashScreen`](../src/components/SplashScreen.jsx) (a marca parada, igual à abertura do Android). Quem não está conectado cai na [tela de boas-vindas](../src/pages/Welcome.jsx), na rota `/`, que anima a marca a partir desse quadro. Ela pula com um toque e não anima com "reduzir movimento".
- **Responsivas:** com menos de 600 px (`useIsMobile()`), a tela vira a interface de celular:
  - barra inferior;
  - botão "+";
  - janelas em tela cheia;
  - deslizar para excluir.

  Todo gesto tem um botão que faz o mesmo.
- **Cores:**
  - todas vêm de [`src/theme/tokens.js`](../src/theme/tokens.js), nos modos claro e escuro, e o tema do MUI é montado em [`createAppTheme.js`](../src/theme/createAppTheme.js);
  - um teste confere o contraste (WCAG AA) de cada combinação;
  - não escreva cores fixas nas telas.
- **Valores em reais:** use o `money()` de `usePreferences()`, para o "esconder valores" valer em todo lugar.
- **Senhas:** use o [`PasswordField`](../src/components/PasswordField.jsx), que já traz o botão "mostrar senha".
- **MUI:** importe cada componente e cada ícone pelo próprio caminho (`import Button from '@mui/material/Button'`). A importação de uma vez levava a biblioteca inteira e deixava o app com 9,5 MB. Um teste reprova.
- **Logo:** a fonte é [`assets/logo.svg`](../assets/logo.svg). Os ícones do Windows, do Android e do site saem dela por `npx electron scripts/brand-assets.cjs`.
- **Acessibilidade:** o teste de interface roda o axe-core em cada tela, nos dois modos, e reprova se encontrar problema grave.

---

## 7. Os testes

| Tipo | Onde | Como rodar |
|---|---|---|
| Regras, armazenamento, sincronização, nuvem (PostgreSQL embutido, PGlite), telas sem navegador, tema, logo | [`tests/`](../tests) | `npm test` |
| Interface: o app de verdade, clicado sozinho (desktop, nuvem com dois computadores e um Supabase falso, web e celulares simulados) | [`tests/e2e/`](../tests/e2e) | `npm run test:e2e` |
| App empacotado (o instalador sem instalar) | [`tests/e2e/pacote.e2e.js`](../tests/e2e/pacote.e2e.js) | `npm run test:pacote` |
| App Android num emulador | [`tests/android/smoke.mjs`](../tests/android/smoke.mjs) | só no GitHub (workflow "App Android") |

Nenhum teste fala com a nuvem de verdade nem toca nos dados de quem roda.

---

## 8. Builds e versões

| O quê | Comando ou workflow | Sai em |
|---|---|---|
| Telas do computador | `npm run build` | `dist/` |
| Instalador do Windows e APK de uma versão | uma tag `vX.Y.Z` → workflow **Publicar uma versão** (o `npm run dist` gera só o instalador, no computador) | Releases do GitHub, com o SHA-256 de cada arquivo; o site mostra os downloads |
| Site oficial | `npm run build:site` (a pasta [`site/`](../site): só HTML e CSS) | `dist-pages/` → raiz do GitHub Pages |
| Versão web | `npm run build:web`; o `npm run build:pages` junta o site e o app, e o workflow **Publicar a versão web** publica os dois a cada mudança na `main` | `dist-web/` → `app/` do GitHub Pages |
| App Android (testes) | workflow **App Android** (a cada pull request e mudança na `main`) | artefato `app-android` da execução |
| Backup da nuvem | workflow **Backup da nuvem**, todo dia | artefato da execução, criptografado |

Como publicar cada um e o que fazer quando algo falha: [manual da equipe](./operacao.md).

---

## 9. Decisões e por quê

| Decisão | Por quê |
|---|---|
| Local-first, com a nuvem opcional | funciona sem internet, e a nuvem pode sair do ar ou pausar sem perda |
| Supabase no plano grátis | custo zero até haver receita; o backup próprio e o "reenviar tudo" cobrem o que o plano grátis não tem |
| Login da nuvem sem e-mail de confirmação | o envio de e-mails grátis do Supabase só funciona para a equipe; as proteções estão em [`supabase/README.md`](../supabase/README.md#contas-da-nuvem-sem-e-mail) |
| Android pelo Capacitor, com o APK gerado no GitHub | as mesmas telas e regras da web, e ninguém precisa instalar o Android Studio |
| APK pelo site, sem a Play Store | sem custo e sem conta de desenvolvedor; o aviso de "apps desconhecidos" é explicado na página de download (Fase 3) |
| Instalador do Windows sem assinatura | o certificado é pago; o aviso do SmartScreen é explicado na página de download (Fase 3) |
| Capacitor 8, e não o 9 | o 9 exige o Node.js 24, e o projeto usa o 22 |
| Electron 45 | só as três versões mais recentes recebem correções de segurança. Antes do 46, trocar as funções síncronas do `safeStorage` ([histórico, item 29](./historico-de-mudancas.md)) |

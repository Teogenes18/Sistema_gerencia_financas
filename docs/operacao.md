# Manual da equipe

O que quem administra o projeto precisa saber: os segredos, como publicar cada versão,
como cuidar da nuvem e o que fazer quando algo dá errado. Para entender o código, veja a
[arquitetura](./arquitetura.md).

> **Regra de ouro:** senhas, chaves e endereços de conexão **nunca** vão para o código,
> para conversas, para issues nem para pull requests. O repositório é público.

---

## 1. Segredos

Ficam em **GitHub → Settings → Secrets and variables → Actions**. Ninguém consegue ver o
valor de um segredo depois de salvo: guarde cada um também num **gerenciador de senhas**,
com **mais de uma pessoa da equipe**.

| Segredo | Para que serve | Quem usa | Se perder |
|---|---|---|---|
| `SUPABASE_DB_URL` | endereço do banco da nuvem (Session pooler, com a senha do banco) | backup diário | crie outra senha do banco no Supabase e atualize o segredo |
| `BACKUP_PASSPHRASE` | senha que criptografa as cópias do backup | backup diário | as cópias antigas **não abrem mais**; crie outra senha, e as próximas cópias usam a nova |
| `ANDROID_KEYSTORE_BASE64` | a chave da equipe que assina o APK (o arquivo `.jks`, em base64) | App Android | **ninguém consegue mais atualizar o app** de quem já o instalou. Veja a seção 6 |
| `ANDROID_KEYSTORE_PASSWORD` e `ANDROID_KEY_PASSWORD` | a senha da chave | App Android | sem ela, a chave não serve. Guarde junto com o `.jks` |
| `ANDROID_KEY_ALIAS` | o nome da chave dentro do arquivo (`gerenciador`) | App Android | é só o nome: cadastre de novo |

**Não são segredos:** o endereço do projeto do Supabase e a chave *publishable*
([`src/core/cloudProject.js`](../src/core/cloudProject.js)). Eles vão dentro do app. Quem
protege os dados são as regras de acesso do banco.

**Para publicar o instalador do Windows**, quem publica usa no próprio computador a
variável `GH_TOKEN`, com um token do GitHub com permissão de escrita no repositório. Ela
não fica no GitHub.

**Ao colar um segredo**, não deixe Enter nem espaço no fim. Os workflows já limpam, mas
é a causa mais comum de "senha incorreta".

---

## 2. Os workflows (GitHub Actions)

| Workflow | Quando roda | O que faz |
|---|---|---|
| **Publicar a versão web** ([`web.yml`](../.github/workflows/web.yml)) | a cada mudança na `main`, ou à mão | roda os testes, gera o site oficial e o app web (em `app/`) e publica os dois no GitHub Pages. Se um teste falhar, nada é publicado |
| **App Android** ([`android.yml`](../.github/workflows/android.yml)) | em cada pull request, a cada mudança na `main`, ou à mão | roda os testes, gera o APK e testa no emulador. Na `main`, o APK sai assinado com a chave da equipe |
| **Backup da nuvem** ([`backup-nuvem.yml`](../.github/workflows/backup-nuvem.yml)) | todo dia às 03:30 (Brasília), ou à mão | copia o banco da nuvem, criptografa e guarda por 30 dias |

**Rodar à mão:** **Actions →** o workflow **→ Run workflow**.

**Um "X" vermelho** num pull request quer dizer que uma verificação falhou. Abra a
verificação, veja a parte em vermelho e corrija antes do merge. Se a falha for da máquina
do GitHub (por exemplo, "device offline" no emulador), use **Re-run failed jobs**.

---

## 3. Publicar uma versão

### Versão web
Automática: o merge na `main` publica em cerca de 3 minutos o site oficial em
**https://teogenes18.github.io/Sistema_gerencia_financas/** e o app em **https://teogenes18.github.io/Sistema_gerencia_financas/app/**. Confira em **Actions →
Publicar a versão web**.

### App do computador (Windows)
1. Atualize o número da versão: `npm version patch` (ou `minor`, ou `major`).
2. Rode `npm test`, `npm run test:e2e` e `npm run test:pacote`.
3. Com o `GH_TOKEN` definido, rode `npm run release`. Ele cria um **Release em rascunho** no GitHub.
4. No GitHub, confira o rascunho (o `.exe`, o `latest.yml` e o `.blockmap` precisam estar lá), escreva as novidades e clique em **Publish release**.
5. Envie a tag: `git push --follow-tags`. A partir daí, o app de quem já instalou encontra a versão nova sozinho.

### App Android
1. Depois do merge na `main`, abra **Actions → App Android →** a execução da `main` **→ Artifacts → app-android**. Esse pacote tem três arquivos:
   - o APK assinado;
   - a soma SHA-256 do APK;
   - o `ASSINATURA.txt`.
2. Confira no `ASSINATURA.txt` a impressão digital do certificado:
   `a8ca72db0c2c8fa7773a7dd94ca182f9cb7150ca18d1ad28e9c74e9d29b4ff1b`.
3. Anexe o APK e a soma ao Release do GitHub dessa versão. O artefato some depois de 30 dias, e o Release fica.

O número da versão do APK sobe sozinho (é o número da execução), para que cada APK
instale por cima do anterior. O nome da versão vem do `package.json`.

---

## 4. A nuvem (Supabase, plano grátis)

- **Painel:** https://supabase.com/dashboard, projeto `gerenciador-financas`. Detalhes técnicos em [`supabase/README.md`](../supabase/README.md).
- **Limites do plano grátis:**
  - 500 MB de banco e 50 mil usuários ativos por mês;
  - **sem backup automático**: quem cuida disso é o nosso workflow;
  - **o projeto pausa depois de uma semana sem uso**. O backup diário conta como uso e evita a pausa.
- **O GitHub desliga os workflows agendados** de um repositório público depois de 60 dias sem nenhuma mudança no repositório, e avisa por e-mail. Se isso acontecer, religue em **Actions → Backup da nuvem → Enable workflow**.
- **Se o projeto pausar mesmo assim:**
  - no painel, clique em **Restore project**;
  - enquanto ele está pausado, os apps continuam funcionando sem internet e sincronizam quando ele voltar.
- **Mudanças no esquema** (pasta `supabase/migrations/`):
  - são aplicadas **à mão**, no **SQL Editor** do painel: copie o arquivo, cole numa query nova e clique em **Run**;
  - depois, anote a data na tabela de migrações do [`supabase/README.md`](../supabase/README.md#projeto-e-migrações-aplicadas);
  - aplique **antes** de publicar a versão do app que depende dela.
- **Passar para o plano pago** (Pro, US$ 25 por mês) só quando houver receita. Ele traz backup automático e tira a pausa.

---

## 5. Atendimento

| Pedido | O que fazer |
|---|---|
| "Alguém criou uma conta com o meu e-mail" | No painel: **Authentication → Users**, procure o e-mail e use **Delete user**. A pessoa cria a conta dela. Quem criou a conta indevida nunca viu dado nenhum |
| "Esqueci a senha da nuvem" | Não existe e-mail de recuperação. A pessoa cria outra conta no app e usa **Reenviar tudo para a nuvem**: os dados estão no computador |
| "Troquei de computador e os dados não abrem" | A chave do banco fica presa à conta do Windows. Se a pessoa usava a sincronização, basta entrar na conta da nuvem no computador novo. Se não usava, só um backup feito pela tela "Backup" recupera os dados ([solução de problemas](../install.md#os-dados-não-abrem-não-foi-possível-abrir-os-dados-protegidos)) |
| "O Windows diz que o app pode ser perigoso" | É o aviso do SmartScreen, porque o instalador não tem assinatura paga: **Mais informações → Executar assim mesmo** |
| "O Android não deixa instalar" | Permita **instalar apps desconhecidos** para o app que abriu o arquivo. Para trocar o APK de teste pelo assinado, desinstale antes |

---

## 6. Quando algo dá errado

| Problema | O que fazer |
|---|---|
| **A nuvem perdeu os dados** | Primeiro, em cada computador: **Sincronização → Reenviar tudo para a nuvem**. Só se não houver aparelho com os dados, restaure o backup diário ([como restaurar](../supabase/README.md#backup-diário)) |
| **O backup diário falhou** | Abra a execução em **Actions**. "password authentication failed" ou "database ... does not exist" indicam o `SUPABASE_DB_URL` errado: copie de novo o Session pooler e troque a senha |
| **"keystore password was incorrect" no App Android** | A senha do segredo não é a da chave. Cadastre de novo `ANDROID_KEYSTORE_PASSWORD` e `ANDROID_KEY_PASSWORD`, sem espaço no fim |
| **A chave do Android se perdeu** | Não há como recuperar. Crie uma chave nova ([`android/README.md`](../android/README.md#a-chave-da-equipe-para-o-apk-assinado)), troque os segredos e avise as pessoas: elas precisam **desinstalar** o app antigo e instalar o novo. Os dados voltam pela sincronização |
| **O site não atualizou** | Veja **Actions → Publicar a versão web**. Se um teste falhou, nada foi publicado. Corrija e faça o merge de novo, ou use **Run workflow** |
| **O emulador falhou num pull request** | Veja quais verificações falharam. Se a tela mudou de texto, atualize [`tests/android/smoke.mjs`](../tests/android/smoke.mjs). Se a falha foi da máquina ("device offline"), use **Re-run failed jobs** |
| **Disco cheio ao rodar os testes** | O Electron (cerca de 360 MB) e o cache do electron-builder ficam no disco do sistema. Veja como usar outro disco no [Guia de Instalação](../install.md#62-iniciar-o-sistema) |

---

## 7. Manutenção de tempos em tempos

- **Todo mês:** `npm audit` no projeto. Se aparecer falha alta ou crítica, atualize o pacote numa etapa própria e rode todos os testes.
- **Electron:** só as três versões mais recentes recebem correções. Confira em https://releases.electronjs.org. Antes do **Electron 46**, troque as funções síncronas do `safeStorage` pelas versões `Async` ([histórico, item 29](./historico-de-mudancas.md)).
- **Node.js:** o projeto usa o 22. O Capacitor 9 e versões futuras de outras bibliotecas vão pedir o 24.
- **Logo:** depois de mudar `assets/logo.svg`, rode `npx electron scripts/brand-assets.cjs` e confira os ícones gerados.
- **Antes de cada versão:** os três testes locais (`npm test`, `npm run test:e2e` e `npm run test:pacote`) e o workflow do Android verde.

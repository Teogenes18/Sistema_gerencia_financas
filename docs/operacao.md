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

**Para publicar uma versão** não é preciso token nenhum: o workflow "Publicar uma versão"
usa a permissão do próprio GitHub (seção 3).

**Ao colar um segredo**, não deixe Enter nem espaço no fim. Os workflows já limpam, mas
é a causa mais comum de "senha incorreta".

---

## 2. Os workflows (GitHub Actions)

| Workflow | Quando roda | O que faz |
|---|---|---|
| **Publicar a versão web** ([`web.yml`](../.github/workflows/web.yml)) | a cada mudança na `main`, ou à mão | roda os testes, gera o site oficial e o app web (em `app/`) e publica os dois no GitHub Pages. Se um teste falhar, nada é publicado |
| **App Android** ([`android.yml`](../.github/workflows/android.yml)) | em cada pull request, a cada mudança na `main`, ou à mão | roda os testes, gera o APK e testa no emulador. Na `main`, o APK sai assinado com a chave da equipe |
| **Publicar uma versão** ([`versao.yml`](../.github/workflows/versao.yml)) | ao enviar uma tag `vX.Y.Z` | gera o instalador do Windows e o APK assinado (com os testes e o emulador), publica o Release com o SHA-256 de cada arquivo e gera o site de novo com os downloads (seção 3) |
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

### App do Windows e app Android (juntos, numa versão)
1. **Mude o número da versão e escreva as notas**, num pull request como os outros:
   - `npm version patch --no-git-tag-version` (ou `minor`, ou `major`). Isso muda o `package.json` e o `package-lock.json`.
   - Crie `docs/versoes/1.2.3.md` com as novidades, escritas para quem usa o app (veja [`docs/versoes/1.0.0.md`](./versoes/1.0.0.md)). Elas vão para a página do Release, abaixo das instruções de download. Sem esse arquivo, o workflow recusa a versão; a versão de teste não precisa dele.
   - Se a Política de Privacidade ou os Termos mudarem, conte isso nas notas: as duas páginas prometem esse aviso.

   Faça o commit ("versão 1.2.3"), abra o PR e faça o merge.
2. **Rode os testes locais** na `main` atualizada: `npm test`, `npm run test:e2e` e `npm run test:pacote`.
3. **Crie e envie a tag**, com a mesma versão do `package.json`:
   ```bash
   git tag v1.2.3
   git push origin v1.2.3
   ```
4. **O GitHub faz o resto** (workflow **Publicar uma versão**, cerca de 15 minutos):
   - confere que a tag é a versão do `package.json`;
   - roda todos os testes, gera o APK assinado e o testa num emulador;
   - gera o instalador do Windows numa máquina Windows;
   - publica o **Release**: o instalador e o APK, com os nomes da versão e com nomes fixos (`Gerenciador-de-Financas-Windows.exe` e `Gerenciador-de-Financas-Android.apk`), o `latest.yml` e o `.blockmap` da atualização automática, o `ASSINATURA.txt` do APK e o `SHA256SUMS.txt`;
   - gera o site de novo, que passa a mostrar a versão nova na seção "Comece agora", com o tamanho e o SHA-256 de cada arquivo.

   Se algum passo falhar, nada é publicado: corrija, apague a tag (`git push origin :v1.2.3` e `git tag -d v1.2.3`) e crie de novo.
5. **Depois:**
   - o app do Windows de quem já instalou encontra a versão nova sozinho;
   - no Android, a pessoa baixa e instala por cima.

**Versão de teste:** uma tag como `v1.2.3-teste.1` faz tudo isso, mas o Release sai como **pré-lançamento**. Nem o site nem a atualização automática do Windows usam essa versão, então dá para testar os arquivos antes de lançar.

**Número da versão do APK** (o `versionCode`, que precisa crescer para instalar por cima):
- nas versões publicadas, ele sai da versão: 1.2.3 vira 1002003;
- nos APKs da `main` e dos pull requests, é o número da execução, sempre menor.

Por isso, os APKs dos artefatos da `main` servem só para testar. As pessoas instalam o APK do Release.

O certificado do APK assinado tem a impressão digital SHA-256
`a8ca72db0c2c8fa7773a7dd94ca182f9cb7150ca18d1ad28e9c74e9d29b4ff1b`, que aparece no `ASSINATURA.txt` de cada versão.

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
| **"Quero que apaguem a minha conta e os meus dados"** (LGPD) | Siga o procedimento abaixo. A lei pede resposta em até 15 dias |

### Apagar uma conta da nuvem e os dados dela (pedido pela LGPD)

**A própria pessoa pode excluir a conta pelo app:** tela **Sincronização → Excluir a
conta**, com a senha da nuvem. Responda os pedidos por e-mail indicando esse caminho.

Se a pessoa não conseguir (esqueceu a senha, por exemplo), a equipe apaga pelo painel.
Apagar o usuário em **Authentication → Users** não basta: os dados financeiros ficam no
"workspace" da conta, que não é apagado junto. Faça nesta ordem, no painel do Supabase:

1. **Confirme o pedido.** Responda pelo e-mail da própria conta, para ter certeza de que quem pediu é o dono.
2. **Ache a conta:** em **Authentication → Users**, procure o e-mail e copie o **User UID**.
3. **Veja os workspaces que só essa conta usa.** No **SQL Editor**, troque `UID` pelo código copiado:
   ```sql
   select w.id, w.name
   from public.workspaces w
   where exists (select 1 from public.workspace_members m where m.workspace_id = w.id and m.user_id = 'UID')
     and not exists (select 1 from public.workspace_members m where m.workspace_id = w.id and m.user_id <> 'UID');
   ```
4. **Apague esses workspaces.** Na mesma consulta, troque o `select w.id, w.name` por `delete` e use `from public.workspaces w` do mesmo jeito. As transações, os bancos e as categorias deles vão junto, porque estão ligados ao workspace.
5. **Apague o usuário:** em **Authentication → Users**, use **Delete user**.
6. **Responda à pessoa:**
   - os dados foram apagados da nuvem;
   - as cópias de segurança diárias que ainda têm os dados somem sozinhas em até 30 dias;
   - os dados no aparelho dela continuam lá, até ela apagá-los (sair da conta na versão do navegador, desinstalar o app ou apagar a pasta de dados no computador).

### Equipe no site

A seção "Quem faz o app" só mostra quem **autorizou**, pelo formulário do GitHub:

1. Cada integrante abre **Issues → New issue → "Equipe: quero aparecer no site"** e preenche o formulário. A autorização é obrigatória, e a da foto é separada.
2. Quem administra copia os dados para [`site/equipe.json`](../site/equipe.json), num pull request:
   ```json
   { "nome": "Maria Souza", "funcao": "Telas e testes", "github": "mariasouza",
     "linkedin": "https://www.linkedin.com/in/mariasouza", "autorizacao": true,
     "foto": "maria-souza.jpg", "autorizacaoFoto": true }
   ```
   A foto vai em `site/img/equipe/`, quadrada e com até cerca de 400 px de lado. Sem foto, o site mostra as iniciais.
3. O build confere tudo: quem não tem `"autorizacao": true` não entra, e a foto só entra com `"autorizacaoFoto": true`. Depois do merge, o site é publicado sozinho.
4. **Para sair do site:** a pessoa comenta na issue ou abre outra. Tire a pessoa do `equipe.json` (e a foto da pasta) e faça o merge.

Com a lista vazia, a seção e o item "Equipe" do menu não aparecem.

### Problemas, sugestões e e-mail

- **Issues do GitHub:** os formulários "Encontrei um problema" e "Tenho uma sugestão" chegam com as etiquetas `problema` e `sugestão`. Responda, e feche a issue quando o problema for corrigido, citando o pull request.
- **E-mail** (contato.gerenciadorfinancas@gmail.com): os pedidos sobre dados pessoais (LGPD) têm prazo de 15 dias. Veja "Apagar uma conta da nuvem".
- O e-mail aparece no app (Ajuda e sugestões, em [`src/core/helpLinks.js`](../src/core/helpLinks.js)) e no site ([`site/projeto.json`](../site/projeto.json)). Se ele mudar, troque nos dois: um teste confere que são iguais.

### Testes com pessoas

1. Crie uma **versão de teste**, `vX.Y.Z-teste.N` (seção 3). Ela sai como pré-lançamento, e o site não a mostra.
2. Mande para quem vai testar o link do Release dessa versão e o [guia para quem vai testar](./roteiro-de-testes.md).
3. As respostas chegam pelas Issues e pelo e-mail. Corrija o que aparecer e, se precisar, crie uma nova versão de teste (`-teste.2`...).

### O site nos buscadores e no compartilhamento

- **Prévia do link:** a imagem é `site/static/compartilhar.png` (1200 × 630 px). Depois de mudar, confira como o link aparece colando o endereço no WhatsApp, ou em https://www.opengraph.xyz.
- **Google (opcional):** para aparecer mais rápido na busca, cadastre o site no Google Search Console (https://search.google.com/search-console) e envie o mapa do site, `https://teogenes18.github.io/Sistema_gerencia_financas/sitemap.xml`. O Search Console pede para provar que o site é de vocês; o jeito mais simples é pela "tag HTML" no `site/index.html`.

### Contato do projeto

O e-mail que aparece na Política de Privacidade e nos Termos de Uso fica em
[`site/projeto.json`](../site/projeto.json), no campo `contato`. Enquanto ele for `null`,
as páginas avisam que o e-mail será publicado antes do lançamento. **Antes do lançamento,
defina o contato:** a LGPD exige um canal para os pedidos das pessoas.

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

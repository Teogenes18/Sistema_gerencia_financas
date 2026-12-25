# App Android

O app Android é a **versão web dentro de um app** ([Capacitor](https://capacitorjs.com) 8):
as mesmas telas, as mesmas regras e a mesma sincronização. O código do app fica em
`src/`; esta pasta só tem o "invólucro" Android.

## Quem gera o APK: o GitHub

Ninguém precisa instalar o Android Studio. A cada mudança na `main`, e em cada pull
request, o workflow [`.github/workflows/android.yml`](../.github/workflows/android.yml) faz o seguinte:

1. Roda todos os testes do projeto.
2. Gera a versão web, copia para cá (`npx cap sync android`) e gera o APK.
3. **Testa o app num emulador Android:**
   - abre o app e confere a tela de login;
   - vai para o cadastro;
   - aperta o "voltar" do Android e confere que o app volta para o login;
   - confere que não houve erro de JavaScript.
4. Guarda o APK, com a soma SHA-256, por 30 dias em **Actions → App Android →** a execução **→ Artifacts → app-android**.
   No APK assinado, o `ASSINATURA.txt` traz a conferência do `apksigner` (a ferramenta oficial do Android) e a impressão digital SHA-256 do certificado da equipe. Ela é pública: serve para qualquer pessoa conferir que o app é de vocês.

Sem a chave da equipe, ou num pull request, o APK é o **de teste**
(`...-teste.apk`): serve para testar no celular, mas não para distribuir. Com a chave,
na `main`, é o **APK assinado**.

**O APK que vai para as pessoas** é o do **Release** de cada versão. Ele é gerado pelo
workflow "Publicar uma versão" quando alguém envia uma tag `vX.Y.Z`, e fica no site para
baixar ([manual da equipe](../docs/operacao.md#3-publicar-uma-versão)). O número da
versão dele (o `versionCode`) sai da versão, 1.2.3 vira 1002003, e fica sempre acima dos
APKs de teste.

## Instalar no celular

1. Baixe o `app-android` da execução (vem um `.zip`) e tire o `.apk` de dentro.
2. Passe o `.apk` para o celular (cabo USB, Google Drive, e-mail...) e toque nele.
3. O Android avisa que é um app de fora da Play Store. Permita **"instalar apps
   desconhecidos"** para o aplicativo que abriu o arquivo (Arquivos, Chrome, Drive...)
   e toque em **Instalar**.
4. Para atualizar, instale o APK novo por cima: os dados continuam. Isso só funciona se
   os dois APKs forem assinados com a mesma chave. O de teste e o assinado não se
   misturam: para trocar de um para o outro, desinstale antes.

## A chave da equipe (para o APK assinado)

O Android só aceita uma atualização se ela vier assinada com a **mesma chave** do app
instalado. **Se a chave se perder, ninguém consegue mais atualizar o app** de quem já
o instalou. Ela é criada uma vez só, e guardada com cuidado.

**Criar a chave** (uma vez, por quem administra o projeto, num computador com Java):

```bash
keytool -genkeypair -v -keystore gerenciador-financas.jks -alias gerenciador -keyalg RSA -keysize 4096 -validity 10000
```

O `keytool` pede uma senha e alguns dados (nome, organização, cidade...). Use a mesma
senha para a chave quando ele perguntar.

**Impressão digital do certificado da equipe** (SHA-256, pública: serve para conferir que
um APK é mesmo de vocês; aparece no `ASSINATURA.txt` de cada APK assinado):

`a8ca72db0c2c8fa7773a7dd94ca182f9cb7150ca18d1ad28e9c74e9d29b4ff1b`

**Guardar:** o arquivo `gerenciador-financas.jks` e a senha vão para um gerenciador de
senhas, com **mais de uma pessoa da equipe**. O arquivo **nunca vai para o
repositório**: o `.gitignore` barra `*.jks` e `*.keystore`.

**Cadastrar no GitHub** (Settings → Secrets and variables → Actions → New repository secret):

| Segredo | Valor |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | o arquivo da chave em base64. No PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("gerenciador-financas.jks")) \| Set-Clipboard` (copia o resultado) |
| `ANDROID_KEYSTORE_PASSWORD` | a senha da chave |
| `ANDROID_KEY_ALIAS` | `gerenciador` |
| `ANDROID_KEY_PASSWORD` | a senha da chave (a mesma) |

A chave só é usada nas execuções da `main`, nunca em pull requests, e é apagada da
máquina do GitHub ao fim do build.

## Proteções

- **Backup do Android desligado** (`allowBackup`, `fullBackupContent` e
  `dataExtractionRules`): o Android não copia os dados financeiros do app para o backup
  do Google nem para outro celular.
- **Dados no aparelho:** o banco do app (o mesmo da versão web, no IndexedDB) fica na
  área privada do app. Nenhum outro app a lê, e o Android criptografa o armazenamento
  com o celular bloqueado.
- **Permissões:** só acesso à internet. Um teste reprova se aparecer outra.
- **Ferramentas de depuração do WebView** desligadas no app.
- **Barras do sistema** no modo `native` (`SystemBars.insetsHandling`), o recomendado pelo Capacitor: o conteúdo fica sempre fora da barra de status e da barra de gestos, sem CSS injetado.
  O modo padrão do Capacitor 8 (`css`) às vezes falhava ao abrir o app ("Error injecting safe area CSS").
- O botão "voltar" do Android volta para a tela anterior, e na primeira tela fecha o app
  ([`src/platform/web/nativeShell.js`](../src/platform/web/nativeShell.js)).

## Para quem desenvolve

- Mudou as telas? Nada a fazer aqui: o workflow copia a versão web a cada build.
- Ícones e tela de abertura: `npx electron scripts/brand-assets.cjs` os gera a partir da logo (`assets/logo.svg` e `assets/logo-marca.svg`), junto com os ícones do Windows e do site.
- Capacitor 8, e não o 9: o 9 exige o Node.js 24, e o projeto usa o 22. Ao passar
  para o Node 24, atualize com `npx cap migrate`.
- Para gerar o APK num computador, é preciso o Android Studio (ou o SDK do Android) e o
  Java 21: `npm run build:web && npx cap sync android`, e depois, nesta pasta,
  `./gradlew assembleDebug`.

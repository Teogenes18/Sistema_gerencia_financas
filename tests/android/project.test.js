import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * O app Android (Capacitor) só é gerado e testado no GitHub (.github/workflows/android.yml,
 * com um emulador). Aqui, no npm test, conferimos o projeto e o workflow: o que não
 * pode se perder numa edição.
 */
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const capacitor = JSON.parse(read('capacitor.config.json'));
const manifest = read('android/app/src/main/AndroidManifest.xml');
const gradle = read('android/app/build.gradle');
const workflow = read('.github/workflows/android.yml');
const commands = workflow.split('\n').filter((line) => !line.trim().startsWith('#')).join('\n');

describe('projeto Android', () => {
  it('é a versão web dentro do app, com o mesmo identificador do desktop', () => {
    expect(capacitor.webDir).toBe('dist-web');
    expect(capacitor.appId).toBe('io.github.teogenes18.gerenciadorfinancas');
    expect(read('electron-builder.yml')).toMatch(new RegExp(`appId: ${capacitor.appId.replace(/\./g, '\\.')}`));
    expect(gradle).toMatch(new RegExp(`applicationId "${capacitor.appId}"`));
    expect(capacitor.android.webContentsDebuggingEnabled).toBe(false);
    expect(capacitor.android.allowMixedContent).toBe(false);
  });

  it('barras do sistema no modo "native" (o recomendado): sem CSS injetado, conteúdo sempre na área visível', () => {
    // O modo padrão do Capacitor 8 ("css") às vezes tenta injetar o CSS antes de a página
    // existir ("Error injecting safe area CSS"). O "native" é o padrão do Capacitor 9.
    expect(capacitor.plugins.SystemBars.insetsHandling).toBe('native');
    expect(read('index.html')).not.toMatch(/viewport-fit=cover/);
    // Sem a tag viewport, o celular abre a página encolhida, como numa tela de computador.
    expect(read('index.html')).toMatch(/<meta name="viewport" content="width=device-width, initial-scale=1">/);
  });

  it('o Android não copia os dados do app para backups nem para outro celular', () => {
    expect(manifest).toMatch(/android:allowBackup="false"/);
    expect(manifest).toMatch(/android:fullBackupContent="false"/);
    expect(manifest).toMatch(/android:dataExtractionRules="@xml\/data_extraction_rules"/);
    const rules = read('android/app/src/main/res/xml/data_extraction_rules.xml');
    for (const section of ['cloud-backup', 'device-transfer']) {
      const block = rules.slice(rules.indexOf(`<${section}>`), rules.indexOf(`</${section}>`));
      for (const domain of ['root', 'file', 'database', 'sharedpref', 'external']) expect(block).toContain(`<exclude domain="${domain}" />`);
    }
  });

  it('o teclado do Android encolhe a tela (o campo em que se digita fica visível)', () => {
    expect(manifest).toMatch(/android:windowSoftInputMode="adjustResize"/);
  });

  it('só pede acesso à internet', () => {
    const permissions = [...manifest.matchAll(/<uses-permission android:name="([^"]+)"/g)].map((m) => m[1]);
    expect(permissions).toEqual(['android.permission.INTERNET']);
  });

  it('assina com a chave da equipe só pelos segredos, nunca pelo código', () => {
    expect(gradle).toMatch(/System\.getenv\('ANDROID_KEYSTORE_FILE'\)/);
    expect(gradle).toMatch(/System\.getenv\('ANDROID_KEYSTORE_PASSWORD'\)/);
    expect(gradle).not.toMatch(/storePassword ["']|keyPassword ["']/);
    expect(read('.gitignore')).toMatch(/^\*\.jks$/m);
    expect(read('.gitignore')).toMatch(/^\*\.keystore$/m);
  });

  it('a versão vem do build (cada APK com um número maior)', () => {
    expect(gradle).toMatch(/versionCode appVersionCode/);
    expect(gradle).toMatch(/versionName appVersionName/);
    expect(commands).toMatch(/code="\$\{\{ github\.run_number \}\}"/);
    expect(commands).toMatch(/-PversionCode="\$code"/);
  });

  it('os ícones do app foram gerados em todos os tamanhos', () => {
    for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
      for (const name of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
        expect(fs.existsSync(path.join(root, 'android/app/src/main/res', `mipmap-${density}`, name)), `${density}/${name}`).toBe(true);
      }
    }
  });
});

describe('workflow do app Android', () => {
  it('só roda no repositório do projeto e só lê o repositório', () => {
    expect(workflow).toMatch(/if: github\.repository == 'Teogenes18\/Sistema_gerencia_financas'/);
    expect(workflow).toMatch(/^permissions:\s*\n\s*contents: read/m);
  });

  it('roda os testes antes de gerar o APK', () => {
    const order = ['run: npm ci', 'run: npm test', 'npm run build:web', 'npx cap sync android', './gradlew'].map((s) => commands.indexOf(s));
    expect(order.every((p) => p >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('tira Enter e quebras de linha do fim das senhas coladas nos segredos', () => {
    expect(commands).toMatch(/ANDROID_KEYSTORE_PASSWORD="\$\(printf '%s' "\$\{ANDROID_KEYSTORE_PASSWORD:-\}" \| tr -d '\\r\\n'\)"/);
    expect(commands).toMatch(/ANDROID_KEY_PASSWORD="\$\(printf '%s' "\$\{ANDROID_KEY_PASSWORD:-\}" \| tr -d '\\r\\n'\)"/);
    expect(commands).toMatch(/export ANDROID_KEYSTORE_PASSWORD ANDROID_KEY_PASSWORD ANDROID_KEY_ALIAS/);
  });

  it('a chave da equipe só é usada na main e nas tags de versão, nunca num pull request', () => {
    const step = workflow.slice(workflow.indexOf('Preparar a chave da equipe'), workflow.indexOf('- name: Gerar o APK'));
    expect(step).toMatch(/if: github\.event_name != 'pull_request' && \(github\.ref == 'refs\/heads\/main' \|\| startsWith\(github\.ref, 'refs\/tags\/v'\)\)/);
    expect(commands).not.toMatch(/echo[^\n]*\$(ANDROID_KEYSTORE_BASE64|ANDROID_KEYSTORE_PASSWORD|ANDROID_KEY_PASSWORD)/);
    expect(commands).toMatch(/rm -f "\$RUNNER_TEMP\/equipe\.jks"/);
  });

  it('testa o app num emulador Android depois de gerá-lo', () => {
    expect(workflow).toMatch(/needs: apk/);
    expect(workflow).toMatch(/ReactiveCircus\/android-emulator-runner@v2/);
    expect(workflow).toMatch(/script: node tests\/android\/smoke\.mjs apk/);
  });

  it('confere a assinatura do APK oficial com o apksigner e guarda o certificado', () => {
    expect(commands).toMatch(/if \[ "\$kind" = release \]; then[\s\S]*apksigner"? verify --verbose --print-certs/);
    expect(commands).toMatch(/ASSINATURA\.txt/);
  });

  it('publica o APK com a soma SHA-256 (para conferir o download)', () => {
    expect(commands).toMatch(/sha256sum \*\.apk \| tee SHA256SUMS\.txt/);
  });
});

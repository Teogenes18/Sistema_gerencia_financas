import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  ANDROID_FILE,
  CERTIFICATE_SHA256,
  WINDOWS_FILE,
  injectDownloads,
  parseSums,
  renderComingSoon,
  renderDownloads
} from '../../scripts/site-release.mjs';

const root = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const HASH_EXE = 'a'.repeat(64);
const HASH_APK = 'b'.repeat(64);
const release = {
  tag_name: 'v1.2.3',
  html_url: 'https://github.com/Teogenes18/Sistema_gerencia_financas/releases/tag/v1.2.3',
  published_at: '2027-01-05T12:00:00Z',
  assets: [
    { name: WINDOWS_FILE, size: 92 * 1024 * 1024, browser_download_url: `https://exemplo.test/${WINDOWS_FILE}` },
    { name: ANDROID_FILE, size: 6 * 1024 * 1024, browser_download_url: `https://exemplo.test/${ANDROID_FILE}` },
    { name: 'SHA256SUMS.txt', size: 300, browser_download_url: 'https://exemplo.test/SHA256SUMS.txt' }
  ]
};
const sums = parseSums(`${HASH_EXE}  ${WINDOWS_FILE}\n${HASH_APK} *${ANDROID_FILE}\n`);

describe('downloads do site', () => {
  it('lê o SHA256SUMS.txt do sha256sum', () => {
    expect(sums).toEqual({ [WINDOWS_FILE]: HASH_EXE, [ANDROID_FILE]: HASH_APK });
    expect(parseSums('lixo\n\n')).toEqual({});
  });

  it('com uma versão publicada: links, tamanhos, data e SHA-256 de cada arquivo', () => {
    const html = renderDownloads(release, sums);
    expect(html).toContain('Versão 1.2.3, de 05/01/2027');
    expect(html).toContain(`href="https://exemplo.test/${WINDOWS_FILE}" aria-label="Baixar para Windows, 92 MB">Baixar (92 MB)</a>`);
    expect(html).toContain(`href="https://exemplo.test/${ANDROID_FILE}" aria-label="Baixar para Android, 6 MB">Baixar (6 MB)</a>`);
    expect(html).toContain(`<code>${HASH_EXE}</code>`);
    expect(html).toContain(`<code>${HASH_APK}</code>`);
    expect(html).toContain(CERTIFICATE_SHA256);
    expect(html).not.toContain('Em breve');
  });

  it('explica o aviso do SmartScreen e o "instalar apps desconhecidos"', () => {
    const html = renderDownloads(release, sums);
    expect(html).toContain('<strong>Mais informações</strong>');
    expect(html).toContain('<strong>Executar assim mesmo</strong>');
    expect(html).toMatch(/role="img" aria-label="Ilustração do aviso do Windows/);
    expect(html).toContain('Permitir desta fonte');
  });

  it('sem os arquivos esperados no Release (ou sem versão), mostra "Em breve"', () => {
    expect(renderDownloads({ ...release, assets: [] }, {})).toBe(renderComingSoon());
    expect(renderComingSoon()).toContain('Em breve');
    expect(renderComingSoon()).toContain('href="./app/"');
  });

  it('o texto vindo do GitHub não vira HTML', () => {
    const html = renderDownloads({ ...release, tag_name: 'v1.0.0<script>' }, sums);
    expect(html).not.toContain('<script>');
    expect(html).toContain('1.0.0&lt;script&gt;');
  });

  it('troca só o bloco entre os marcadores do site/index.html', () => {
    const source = read('site/index.html');
    const out = injectDownloads(source, '<p>NOVO</p>');
    expect(out).toContain('<p>NOVO</p>');
    expect(out).not.toContain('downloads:inicio');
    expect(out).toContain('id="baixar"');
    expect(out).toContain('id="perguntas"');
    expect(() => injectDownloads('<p>sem marcadores</p>', '')).toThrow();
  });

  it('o certificado é o mesmo do android/README.md', () => {
    expect(read('android/README.md')).toContain(CERTIFICATE_SHA256);
  });
});

describe('workflow "Publicar uma versão"', () => {
  const workflow = read('.github/workflows/versao.yml');

  it('roda nas tags de versão e confere a versão do package.json', () => {
    expect(workflow).toMatch(/push:\s*\n\s*tags: \['v\*'\]/);
    expect(workflow).toContain("version=\"$(node -p \"require('./package.json').version\")\"");
  });

  it('reaproveita o workflow do Android (testes, APK assinado e emulador) e gera o instalador no Windows', () => {
    expect(workflow).toMatch(/uses: \.\/\.github\/workflows\/android\.yml\s*\n\s*secrets: inherit/);
    expect(read('.github/workflows/android.yml')).toMatch(/workflow_call: \{\}/);
    expect(workflow).toMatch(/runs-on: windows-latest/);
    expect(workflow).toContain('npx --yes electron-builder@26.18.1 --win --publish never');
  });

  it('publica com os nomes fixos que o site usa, o SHA-256 e os arquivos da atualização automática', () => {
    expect(workflow).toContain(`publicar/${WINDOWS_FILE}`);
    expect(workflow).toContain(`publicar/${ANDROID_FILE}`);
    expect(workflow).toContain('sha256sum *.exe *.apk | tee SHA256SUMS.txt');
    expect(workflow).toMatch(/latest\.yml/);
    expect(workflow).toMatch(/\.blockmap/);
  });

  it('só o passo de publicar escreve no repositório, e o resto só lê', () => {
    expect(workflow).toMatch(/^permissions:\s*\n\s*contents: read/m);
    const publish = workflow.slice(workflow.indexOf('  publicar:'));
    expect(publish).toMatch(/permissions:\s*\n\s*contents: write\s*\n\s*actions: write/);
    expect(workflow.slice(0, workflow.indexOf('  publicar:'))).not.toMatch(/contents: write/);
  });

  it('versão para todo mundo exige as notas em docs/versoes/X.Y.Z.md, e elas vão para o Release', () => {
    expect(workflow).toContain('[ "$prerelease" = false ] && [ ! -f "docs/versoes/$base.md" ]');
    expect(workflow).toContain('cat "docs/versoes/${VERSION%%-*}.md"');
    const version = JSON.parse(read('package.json')).version;
    expect(fs.existsSync(path.join(root, 'docs', 'versoes', `${version}.md`))).toBe(true);
  });

  it('versão de teste vira pré-lançamento e não atualiza o site', () => {
    expect(workflow).toContain('flags+=(--prerelease)');
    expect(workflow).toMatch(/if: needs\.conferir\.outputs\.prerelease == 'false'\s*\n[\s\S]*gh workflow run web\.yml --ref main/);
  });

  it('nenhum segredo escrito no workflow', () => {
    expect(workflow).not.toMatch(/sb_secret_|-----BEGIN|password:/i);
  });
});

// Gera todos os ícones do app a partir da logo (assets/logo.svg e assets/logo-marca.svg),
// com o próprio Electron do projeto: nada para instalar.
//
// Uso (depois de mudar a logo): npx electron scripts/brand-assets.cjs
//
// Gera:
// - assets/icon.png (512 px) e assets/icon.ico (16 a 256 px): o app e o instalador do Windows;
// - assets/apple-touch-icon.png (180 px): o atalho do site na tela do celular;
// - Android (android/app/src/main/res):
//   - mipmap-*/ic_launcher.png e ic_launcher_round.png: o ícone inteiro (Android 7);
//   - mipmap-*/ic_launcher_foreground.png: só o desenho, na "zona segura" do ícone
//     adaptativo do Android 8+ (o sistema recorta a borda conforme o aparelho). O fundo
//     azul-petróleo vem de values/ic_launcher_background.xml;
//   - drawable*/splash.png: a tela de abertura, com o desenho no centro do fundo azul-petróleo.
const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, nativeImage } = require('electron');

const ROOT = path.resolve(__dirname, '..');
const ASSETS = path.join(ROOT, 'assets');
const RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
const BACKGROUND = '#0E4A5A'; // o mesmo azul-petróleo de src/theme/tokens.js (hero)
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
// Ícone adaptativo: 108 dp de tela; o quadrado de 100 unidades da logo vira 72 dp, e o
// desenho fica dentro do círculo seguro de 66 dp.
const ADAPTIVE_SCALE = 72 / 108;
// Tela de abertura: o quadrado da logo ocupa 45% do lado menor da tela.
const SPLASH_SCALE = 0.45;

const svgUrl = (file) => `data:image/svg+xml;base64,${fs.readFileSync(path.join(ASSETS, file)).toString('base64')}`;

/**
 * Desenha a logo numa tela (canvas) de width x height px e devolve o PNG.
 * shape: 'none' (fundo transparente), 'square' ou 'circle' (fundo azul-petróleo).
 * scale: tamanho do quadrado de 100 unidades da logo, em relação ao lado menor da tela.
 */
async function render(win, file, { width, height = width, scale = 1, shape = 'none' }) {
  const dataUrl = await win.webContents.executeJavaScript(`(async () => {
    const img = new Image();
    img.src = ${JSON.stringify(svgUrl(file))};
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = ${width};
    canvas.height = ${height};
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    if (${JSON.stringify(shape)} === 'square') {
      ctx.fillStyle = ${JSON.stringify(BACKGROUND)};
      ctx.fillRect(0, 0, ${width}, ${height});
    } else if (${JSON.stringify(shape)} === 'circle') {
      ctx.fillStyle = ${JSON.stringify(BACKGROUND)};
      ctx.beginPath();
      ctx.arc(${width} / 2, ${height} / 2, Math.min(${width}, ${height}) / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    const side = Math.min(${width}, ${height}) * ${scale};
    ctx.drawImage(img, (${width} - side) / 2, (${height} - side) / 2, side, side);
    return canvas.toDataURL('image/png');
  })()`);
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

/** Arquivo .ico com várias imagens PNG (o formato que o Windows aceita desde o Vista). */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // ícone
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, png } of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt16LE(1, 4); // planos
    entry.writeUInt16LE(32, 6); // bits por pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

function write(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  console.log(path.relative(ROOT, file));
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadURL('about:blank');

  write(path.join(ASSETS, 'icon.png'), await render(win, 'logo.svg', { width: 512 }));
  const icoImages = [];
  for (const size of ICO_SIZES) icoImages.push({ size, png: await render(win, 'logo.svg', { width: size }) });
  write(path.join(ASSETS, 'icon.ico'), ico(icoImages));
  write(path.join(ASSETS, 'apple-touch-icon.png'), await render(win, 'logo-marca.svg', { width: 180, shape: 'square' }));

  for (const [density, factor] of Object.entries(DENSITIES)) {
    const dir = path.join(RES, `mipmap-${density}`);
    const legacy = Math.round(48 * factor);
    const adaptive = Math.round(108 * factor);
    write(path.join(dir, 'ic_launcher.png'), await render(win, 'logo.svg', { width: legacy }));
    write(path.join(dir, 'ic_launcher_round.png'), await render(win, 'logo-marca.svg', { width: legacy, shape: 'circle' }));
    write(path.join(dir, 'ic_launcher_foreground.png'), await render(win, 'logo-marca.svg', { width: adaptive, scale: ADAPTIVE_SCALE }));
  }
  write(
    path.join(RES, 'values', 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BACKGROUND}</color>\n</resources>\n`
  );

  // Telas de abertura: as mesmas pastas e tamanhos que o Capacitor criou.
  for (const folder of fs.readdirSync(RES).filter((name) => name.startsWith('drawable'))) {
    const file = path.join(RES, folder, 'splash.png');
    if (!fs.existsSync(file)) continue;
    const { width, height } = nativeImage.createFromPath(file).getSize();
    write(file, await render(win, 'logo-marca.svg', { width, height, scale: SPLASH_SCALE, shape: 'square' }));
  }

  app.quit();
});

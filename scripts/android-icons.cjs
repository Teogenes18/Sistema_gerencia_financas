// Gera os ícones do app Android (android/app/src/main/res/mipmap-*) a partir de
// assets/icon.png, com o próprio Electron do projeto (nativeImage), sem instalar nada.
//
// Uso: npx electron scripts/android-icons.cjs
//
// - ic_launcher.png e ic_launcher_round.png: o ícone inteiro (Android 7, que não usa
//   ícones adaptativos).
// - ic_launcher_foreground.png: o ícone no centro de uma tela transparente, ocupando
//   60% dela. É a "zona segura" do ícone adaptativo do Android 8+: o sistema recorta a
//   borda conforme o formato do aparelho (redondo, quadrado...). O fundo é branco
//   (values/ic_launcher_background.xml).
const path = require('path');
const fs = require('fs');
const { app, nativeImage } = require('electron');

const ROOT = path.resolve(__dirname, '..');
const SOURCE = path.join(ROOT, 'assets', 'icon.png');
const RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const SAFE_ZONE = 0.6;

/** O ícone redimensionado para `inner` px, no centro de uma tela transparente de `size` px. */
function padded(source, size, inner) {
  const scaled = source.resize({ width: inner, height: inner, quality: 'best' });
  const pixels = scaled.toBitmap(); // BGRA, inner x inner
  const canvas = Buffer.alloc(size * size * 4, 0);
  const offset = Math.floor((size - inner) / 2);
  for (let y = 0; y < inner; y++) {
    pixels.copy(canvas, ((y + offset) * size + offset) * 4, y * inner * 4, (y + 1) * inner * 4);
  }
  return nativeImage.createFromBitmap(canvas, { width: size, height: size });
}

app.whenReady().then(() => {
  const source = nativeImage.createFromPath(SOURCE);
  if (source.isEmpty()) throw new Error(`Não foi possível ler ${SOURCE}`);
  for (const [density, factor] of Object.entries(DENSITIES)) {
    const dir = path.join(RES, `mipmap-${density}`);
    fs.mkdirSync(dir, { recursive: true });
    const legacy = Math.round(48 * factor);
    const adaptive = Math.round(108 * factor);
    const icon = source.resize({ width: legacy, height: legacy, quality: 'best' }).toPNG();
    fs.writeFileSync(path.join(dir, 'ic_launcher.png'), icon);
    fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), icon);
    fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), padded(source, adaptive, Math.round(adaptive * SAFE_ZONE)).toPNG());
    console.log(`mipmap-${density}: ${legacy} px e ${adaptive} px`);
  }
  app.quit();
});

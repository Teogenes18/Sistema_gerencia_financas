/**
 * Atualização automática (electron-updater), a partir dos Releases do GitHub.
 *
 * - Só no app instalado: em desenvolvimento e nos testes não há atualização.
 * - Ao abrir, procura uma versão nova e a baixa em segundo plano.
 * - Quando o download termina, pergunta se a pessoa quer reiniciar agora;
 *   se escolher "Depois", a versão nova é instalada quando o app for fechado.
 * - Sem internet ou com o GitHub fora do ar, nada acontece além de um aviso no log.
 * - O electron-updater confere o SHA-512 de cada arquivo baixado (informado no
 *   latest.yml do Release, servido por HTTPS) antes de instalar.
 *
 * Os dados não são afetados: ficam em %APPDATA%\gerencia-financas, fora da
 * pasta do programa, e as migrações da versão nova fazem backup antes de mudar
 * a estrutura do banco.
 *
 * As dependências são recebidas por parâmetro para poder testar sem o Electron.
 */
function setupAutoUpdates({ autoUpdater, dialog, getWindow, isPackaged, disabled = false, logger = console }) {
  if (!isPackaged || disabled) return { enabled: false };

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = logger;

  autoUpdater.on('error', (error) => {
    logger.warn(`Não foi possível procurar ou baixar atualizações: ${error && error.message}`);
  });

  autoUpdater.on('update-downloaded', async (info) => {
    const window = getWindow();
    const { response } = await dialog.showMessageBox(window || undefined, {
      type: 'info',
      buttons: ['Reiniciar agora', 'Depois'],
      defaultId: 0,
      cancelId: 1,
      title: 'Atualização disponível',
      message: `A versão ${info && info.version} do Gerenciador de Finanças foi baixada.`,
      detail: 'Reinicie para usar a versão nova. Se preferir, ela será instalada quando você fechar o aplicativo. Seus dados não são afetados.'
    });
    if (response === 0) autoUpdater.quitAndInstall();
  });

  const check = () =>
    Promise.resolve()
      .then(() => autoUpdater.checkForUpdates())
      .catch((error) => logger.warn(`Não foi possível procurar atualizações: ${error && error.message}`));

  return { enabled: true, check };
}

module.exports = { setupAutoUpdates };

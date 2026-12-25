const { app, BrowserWindow, ipcMain, dialog, safeStorage, session: electronSession, Menu, shell } = require('electron');
const crypto = require('crypto');
const path = require('path');
const { getDataDirectory, prepareDatabaseFile } = require('./src/server/database/location');
const { createTrustedUrls, isTrustedSender, hardenWebContents, denyAllPermissions } = require('./src/desktop/security');
const { setupAutoUpdates } = require('./src/desktop/updater');

// Pasta de dados do Electron FIXA, igual em desenvolvimento e no app instalado.
// Não mude este nome: a chave do banco (data/chave.bin) é protegida pelo safeStorage,
// que depende desta pasta. Com outro nome (por exemplo, o productName do instalador,
// "Gerenciador de Finanças"), a chave não abriria mais e os dados ficariam inacessíveis.
const USER_DATA_FOLDER = 'gerencia-financas';
app.setPath('userData', path.join(app.getPath('appData'), USER_DATA_FOLDER));

const isDev = process.env.NODE_ENV === 'development';
const DEV_SERVER_URL = 'http://localhost:1234';
const INDEX_FILE = path.join(__dirname, 'dist', 'index.html');
// Só as telas do app são confiáveis: dist/index.html ou, em desenvolvimento, o servidor do Parcel.
const isTrustedUrl = createTrustedUrls({ indexFile: INDEX_FILE, devServerUrl: isDev ? DEV_SERVER_URL : null });

// Todas as telas rodam isoladas do sistema (sandbox), sem acesso a Node.
app.enableSandbox();

// Uma instância por vez: duas janelas do app gravando no mesmo banco poderiam se atrapalhar.
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}
app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

// Cada página criada (inclusive a das ferramentas de desenvolvimento) recebe as proteções.
app.on('web-contents-created', (event, contents) => hardenWebContents(contents, isTrustedUrl));

// O banco fica na pasta de dados do usuário (no Windows, %APPDATA%\gerencia-financas\data),
// e não na pasta do aplicativo, que é somente leitura depois de instalado e é
// substituída a cada atualização. Precisa ser definido antes de carregar
// ./src/server/database, que lê FINANCE_DB_STORAGE ao ser carregado.
// Se a variável já vier definida (testes ou depuração), ela é respeitada.
if (!process.env.FINANCE_DB_STORAGE) {
  try {
    const { path: databasePath, migratedFrom } = prepareDatabaseFile({
      dataDir: getDataDirectory(app.getPath('appData')),
      legacyPath: path.join(__dirname, 'finance.sqlite')
    });
    process.env.FINANCE_DB_STORAGE = databasePath;

    if (migratedFrom) {
      console.info(`Banco de dados copiado de ${migratedFrom} para ${databasePath}. O arquivo antigo foi mantido.`);
    }
  } catch (error) {
    console.error('Erro ao preparar o banco de dados:', error);
    dialog.showErrorBox(
      'Erro ao abrir os dados',
      `Não foi possível preparar o banco de dados do aplicativo.\n\n${error.message}`
    );
    // Encerra antes de carregar o módulo do banco, para não abrir um banco no local errado.
    process.exit(1);
  }
}

const { configureEncryption, initializeDatabase } = require('./src/server/database');
const { loadOrCreateKey } = require('./src/server/database/encryptionKey');
const { helpLink } = require('./src/core/helpLinks');
const { contar } = require('./src/core/text');
const {
  backupController,
  bankController,
  categoryController,
  importController,
  transactionController,
  userController
} = require('./src/server/controllers');
const { readBackupFile, suggestedBackupName, writeBackupFile } = require('./src/server/backupFile');
const session = require('./src/server/session');
const { createClient } = require('@supabase/supabase-js');
const { createCloudSync } = require('./src/desktop/cloud');
const { createCloudSessionStore } = require('./src/desktop/cloudSessionStore');
const { loadCloudConfig } = require('./src/desktop/cloudConfig');
const localStore = require('./src/server/store/sequelizeStore');

let mainWindow;
/**
 * Abre o banco de dados criptografado. A chave fica em data/chave.bin, protegida
 * pelo cofre do sistema (safeStorage: no Windows, a proteção da conta do usuário),
 * que só pode ser usado depois que o Electron fica pronto.
 */
async function openDatabase() {
  await app.whenReady();
  denyAllPermissions(electronSession.defaultSession);
  // Sem o menu padrão no app compilado (ele traz "Recarregar" e "Ferramentas de desenvolvimento").
  if (!isDev && process.platform !== 'darwin') Menu.setApplicationMenu(null);
  const { key, created } = loadOrCreateKey({
    dataDir: path.dirname(process.env.FINANCE_DB_STORAGE),
    protector: safeStorage
  });
  if (created) console.info('Chave de criptografia dos dados criada.');
  configureEncryption(key);
  return initializeDatabase();
}

const dbReady = openDatabase();

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 700,
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      // Ferramentas de desenvolvimento só em desenvolvimento.
      devTools: isDev
    }
  });

  const devtoolsDisabled = process.env.DISABLE_DEVTOOLS === 'true';

  if (isDev) {
    mainWindow.loadURL(DEV_SERVER_URL);
    if (!devtoolsDisabled) mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(INDEX_FILE);
  }
}
/**
 * Canais de IPC entre as telas e o back-end.
 *
 * De quem são os dados é decidido AQUI, pela sessão registrada no login
 * (src/server/session.js). As telas não enviam o usuário, e qualquer
 * identificador de usuário que chegue nos argumentos é ignorado de propósito:
 * uma tela não pode pedir os dados de outra pessoa.
 */
// Backup escolhido para restaurar, à espera da confirmação na tela.
let pendingRestore = null;

// Canais que alteram dados: depois deles, a sincronização roda sozinha em alguns segundos.
const WRITE_CHANNELS = new Set([
  'addCategory', 'renameCategory', 'deleteCategory',
  'addBank', 'setBankStatus', 'updateBank', 'deleteBank',
  'addTransaction', 'delete-transaction', 'updateTransactionStatus', 'updateTransaction',
  'restoreBackup', 'importTransactions'
]);

/**
 * Sincronização com a nuvem (src/desktop/cloud.js). O login da nuvem fica em
 * data/nuvem, criptografado pelo cofre do sistema, e as chamadas à nuvem são feitas
 * só aqui: as telas recebem apenas a situação e as mensagens.
 */
function createCloud() {
  return createCloudSync({
    createClient,
    config: loadCloudConfig(),
    store: localStore,
    sessions: createCloudSessionStore({ dir: path.join(path.dirname(process.env.FINANCE_DB_STORAGE), 'nuvem'), protector: safeStorage }),
    // Ao entrar na conta da nuvem num segundo computador, a conta local passa a usar o workspace de lá.
    setWorkspace: (userId, workspaceId) => {
      const current = session.getSession();
      if (current && current.userId === userId) session.setSession({ userId, workspaceId });
    }
  });
}
let cloud = null;

function registerIpcHandlers() {
  const current = () => session.requireSession();
  cloud = createCloud();

  // Todo canal confere quem pediu: só as telas do app (e não outra página ou um iframe)
  // falam com o processo principal.
  const handle = (channel, listener) =>
    ipcMain.handle(channel, async (event, ...args) => {
      if (!isTrustedSender(event, isTrustedUrl)) {
        console.warn(`Pedido de IPC recusado (${channel}) vindo de ${event.senderFrame ? event.senderFrame.url : 'origem desconhecida'}`);
        throw new Error('Pedido recusado: origem não confiável.');
      }
      const result = await listener(event, ...args);
      if (WRITE_CHANNELS.has(channel) && session.getSession()) cloud.onLocalChange(session.getSession());
      return result;
    });

  // Ajuda e sugestões: a tela pede um link pelo nome, e só os endereços de
  // src/core/helpLinks.js podem ser abertos (no navegador ou no programa de e-mail).
  handle('openHelpLink', async (event, name) => {
    const url = helpLink(name);
    if (!url) return { success: false, message: 'Link de ajuda desconhecido.' };
    await shell.openExternal(url);
    return { success: true };
  });

  // Conta e sessão
  handle('registerUser', async (event, user) => {
    return userController.registerUser(user);
  });

  handle('loginUser', async (event, credentials) => {
    const result = await userController.loginUser(credentials);
    if (!result.success) {
      session.clearSession();
      return result;
    }
    session.setSession({ userId: result.userId, workspaceId: result.workspaceId });
    pendingRestore = null;
    // Se a conta estiver conectada à nuvem, sincroniza agora e a cada 5 minutos.
    cloud.start(session.getSession());
    // O workspace fica só no processo principal; as telas não precisam dele.
    const { workspaceId, ...forRenderer } = result;
    return forRenderer;
  });

  handle('logoutUser', async () => {
    cloud.stop();
    session.clearSession();
    pendingRestore = null;
    return { success: true };
  });

  handle('checkUserExists', async () => {
    return userController.checkUserExists();
  });

  // Categorias: as 8 padrão (comuns a todos) e as próprias do workspace
  handle('listCategories', async () => {
    return categoryController.listCategories(current());
  });

  handle('addCategory', async (event, category) => {
    return categoryController.addCategory(current(), category);
  });

  handle('renameCategory', async (event, { id, name }) => {
    return categoryController.renameCategory(current(), id, { name });
  });

  handle('deleteCategory', async (event, { id, replacementId }) => {
    return categoryController.deleteCategory(current(), id, { replacementId });
  });

  // Bancos
  handle('addBank', async (event, bank) => {
    return bankController.addBank(current(), bank);
  });

  handle('listBanks', async () => {
    return bankController.listBanks(current());
  });

  handle('setBankStatus', async (event, id) => {
    return bankController.setBankStatus(current(), id);
  });

  handle('updateBank', async (event, { id, changes }) => {
    return bankController.updateBank(current(), id, changes);
  });

  handle('deleteBank', async (event, { id, options }) => {
    return bankController.deleteBank(current(), id, options);
  });

  // Transações
  handle('addTransaction', async (event, tx) => {
    return transactionController.addTransaction(current(), tx);
  });

  handle('listTransactions', async () => {
    return transactionController.listTransactions(current());
  });

  handle('delete-transaction', async (event, { id }) => {
    return transactionController.deleteTransaction(current(), id);
  });

  handle('updateTransactionStatus', async (event, { id, status }) => {
    try {
      return await transactionController.updateTransactionStatus(current(), id, status);
    } catch (error) {
      console.error('Erro ao atualizar status:', error);
      return { success: false, message: 'Erro ao atualizar status.' };
    }
  });

  handle('updateTransaction', async (event, { id, updates }) => {
    try {
      return await transactionController.updateTransaction(current(), id, updates);
    } catch (error) {
      console.error('Erro ao atualizar transação:', error);
      return { success: false, message: 'Erro ao atualizar transação.' };
    }
  });

  // Backup e restauração (da conta conectada; ver src/server/controllers/backupController.js).
  // As janelas de arquivo são abertas aqui: as telas nunca informam caminhos de arquivo.
  handle('createBackup', async () => {
    const owner = current();
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Salvar backup',
      defaultPath: path.join(app.getPath('documents'), suggestedBackupName()),
      filters: [{ name: 'Backup do Gerenciador de Finanças', extensions: ['json'] }]
    });
    if (canceled || !filePath) return { success: false, canceled: true };
    try {
      const backup = await backupController.exportWorkspace(owner);
      writeBackupFile(filePath, backup);
      const { categories, banks, transactions } = backup.data;
      return {
        success: true,
        filePath,
        message: `Backup salvo em ${filePath} (${contar(transactions.length, 'transação', 'transações')}, ${contar(banks.length, 'banco', 'bancos')}, ${contar(categories.length, 'categoria própria', 'categorias próprias')}).`
      };
    } catch (error) {
      console.error('Erro ao salvar o backup:', error);
      return { success: false, message: `Não foi possível salvar o backup: ${error.message}` };
    }
  });

  // 1º passo da restauração: escolher e conferir o arquivo, sem alterar nada.
  // O conteúdo fica guardado aqui; a tela recebe só um código para confirmar.
  handle('chooseBackupToRestore', async () => {
    const owner = current();
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: 'Escolher backup para restaurar',
      defaultPath: app.getPath('documents'),
      properties: ['openFile'],
      filters: [{ name: 'Backup do Gerenciador de Finanças', extensions: ['json'] }]
    });
    if (canceled || !filePaths || !filePaths[0]) return { success: false, canceled: true };
    pendingRestore = null;
    let backup;
    try {
      backup = readBackupFile(filePaths[0]);
    } catch (error) {
      return { success: false, message: error.message, errors: [] };
    }
    const result = await backupController.inspectBackup(owner, backup);
    if (!result.success) return result;
    const token = crypto.randomUUID();
    pendingRestore = { token, userId: owner.userId, backup, fileName: path.basename(filePaths[0]) };
    return { ...result, token, fileName: pendingRestore.fileName };
  });

  // 2º passo: a pessoa confirmou na tela.
  handle('restoreBackup', async (event, token) => {
    const owner = current();
    const pending = pendingRestore;
    if (!pending || pending.token !== token || pending.userId !== owner.userId) {
      return { success: false, message: 'Escolha o arquivo de backup de novo.' };
    }
    pendingRestore = null;
    try {
      return await backupController.restoreWorkspace(owner, pending.backup);
    } catch (error) {
      console.error('Erro ao restaurar o backup:', error);
      return { success: false, message: 'Erro ao restaurar o backup. Nada foi alterado.' };
    }
  });

  // Sincronização com a nuvem (a conta da nuvem é da conta local conectada)
  handle('cloudStatus', async () => cloud.status(current()));
  handle('cloudSignUp', async (event, credentials) => cloud.signUp(current(), credentials));
  handle('cloudSignIn', async (event, credentials) => cloud.signIn(current(), credentials));
  handle('cloudSignOut', async () => cloud.signOut(current()));
  handle('cloudSyncNow', async () => cloud.syncNow(current()));
  handle('cloudResendAll', async () => cloud.resendAll(current()));
  handle('cloudDeleteAccount', async (event, confirmation) => cloud.deleteAccount(current(), confirmation));
  handle('cloudChangePassword', async (event, passwords) => cloud.changePassword(current(), passwords));

  // Importação
  handle('validateImportFile', async (event, transactions) => {
    try {
      return await importController.validateImportFile(transactions);
    } catch (error) {
      console.error('Erro ao validar arquivo:', error);
      return { success: false, message: 'Erro ao validar arquivo.' };
    }
  });

  handle('checkImportDuplicates', async (event, { transactions, bankId }) => {
    try {
      return await importController.checkImportDuplicates(current(), transactions, bankId);
    } catch (error) {
      console.error('Erro ao procurar transações repetidas:', error);
      return { success: false, message: 'Erro ao procurar transações repetidas.', duplicates: [] };
    }
  });

  handle('importTransactions', async (event, { transactions, bankId, options }) => {
    try {
      return await importController.importTransactions(current(), transactions, bankId, {
        importDuplicates: Boolean(options && options.importDuplicates)
      });
    } catch (error) {
      console.error('Erro ao importar transações:', error);
      return { success: false, message: 'Erro ao importar transações.' };
    }
  });
}

dbReady
  .then(() => app.whenReady())
  .then(() => {
    registerIpcHandlers();
    createWindow();
    // Atualização automática: só no app instalado (FINANCE_DISABLE_UPDATES=1 desliga, ex.: nos testes).
    const updates = setupAutoUpdates({
      autoUpdater: require('electron-updater').autoUpdater,
      dialog,
      getWindow: () => mainWindow,
      isPackaged: app.isPackaged,
      disabled: process.env.FINANCE_DISABLE_UPDATES === '1'
    });
    if (updates.enabled) updates.check();
  })
  .catch(async error => {
    console.error('Erro ao inicializar a aplicação:', error);
    // Sem esta mensagem o app simplesmente não abriria, sem explicar o motivo.
    await app.whenReady();
    const dataDir = path.dirname(process.env.FINANCE_DB_STORAGE);
    if (error && ['KEY_UNREADABLE', 'KEY_MISMATCH', 'KEY_PROTECTION_UNAVAILABLE'].includes(error.code)) {
      dialog.showErrorBox(
        'Não foi possível abrir os dados protegidos',
        `${error.message}\n\n` +
          'Seus dados não foram apagados, mas só podem ser abertos com a chave guardada na conta do Windows em que foram criados.\n\n' +
          'Se você tem um arquivo de backup do app (tela "Backup"), dá para recuperar os dados:\n' +
          '1. Feche o app e mova os arquivos finance.sqlite e chave.bin da pasta abaixo para outro lugar (não apague).\n' +
          '2. Abra o app, crie a conta e use Backup > Escolher arquivo de backup.\n\n' +
          `Pasta dos dados: ${dataDir}`
      );
      app.quit();
      return;
    }
    dialog.showErrorBox(
      'Erro ao abrir os dados',
      'Não foi possível abrir ou atualizar o banco de dados do aplicativo.\n\n' +
        `${error.message}\n\n` +
        `Seus dados não foram apagados. Se uma atualização do banco estava sendo aplicada, ` +
        `há uma cópia de segurança em:\n${path.join(path.dirname(process.env.FINANCE_DB_STORAGE), 'backups')}`
    );
    app.quit();
  });

app.on('window-all-closed', () => {
  if (cloud) cloud.stop();
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  dbReady
    .then(() => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    })
    .catch(error => {
      console.error('Erro ao reativar a aplicação:', error);
    });
});

const { app, BrowserWindow, ipcMain, dialog, safeStorage } = require('electron');
const crypto = require('crypto');
const path = require('path');
const { getDataDirectory, prepareDatabaseFile } = require('./src/server/database/location');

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

let mainWindow;
/**
 * Abre o banco de dados criptografado. A chave fica em data/chave.bin, protegida
 * pelo cofre do sistema (safeStorage: no Windows, a proteção da conta do usuário),
 * que só pode ser usado depois que o Electron fica pronto.
 */
async function openDatabase() {
  await app.whenReady();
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
    icon: path.join(__dirname, 'assets', 'logo.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  const isDev = process.env.NODE_ENV === 'development';
  const devtoolsDisabled = process.env.DISABLE_DEVTOOLS === 'true';

  if (isDev) {
    mainWindow.loadURL('http://localhost:1234');
    if (!devtoolsDisabled) mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(path.join(__dirname, 'dist', 'index.html'));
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

function registerIpcHandlers() {
  const current = () => session.requireSession();

  // Conta e sessão
  ipcMain.handle('registerUser', async (event, user) => {
    return userController.registerUser(user);
  });

  ipcMain.handle('loginUser', async (event, credentials) => {
    const result = await userController.loginUser(credentials);
    if (!result.success) {
      session.clearSession();
      return result;
    }
    session.setSession({ userId: result.userId, workspaceId: result.workspaceId });
    pendingRestore = null;
    // O workspace fica só no processo principal; as telas não precisam dele.
    const { workspaceId, ...forRenderer } = result;
    return forRenderer;
  });

  ipcMain.handle('logoutUser', async () => {
    session.clearSession();
    pendingRestore = null;
    return { success: true };
  });

  ipcMain.handle('checkUserExists', async () => {
    return userController.checkUserExists();
  });

  // Categorias: as 8 padrão (comuns a todos) e as próprias do workspace
  ipcMain.handle('listCategories', async () => {
    return categoryController.listCategories(current());
  });

  ipcMain.handle('addCategory', async (event, category) => {
    return categoryController.addCategory(current(), category);
  });

  ipcMain.handle('renameCategory', async (event, { id, name }) => {
    return categoryController.renameCategory(current(), id, { name });
  });

  ipcMain.handle('deleteCategory', async (event, { id, replacementId }) => {
    return categoryController.deleteCategory(current(), id, { replacementId });
  });

  // Bancos
  ipcMain.handle('addBank', async (event, bank) => {
    return bankController.addBank(current(), bank);
  });

  ipcMain.handle('listBanks', async () => {
    return bankController.listBanks(current());
  });

  ipcMain.handle('setBankStatus', async (event, id) => {
    return bankController.setBankStatus(current(), id);
  });

  ipcMain.handle('updateBank', async (event, { id, changes }) => {
    return bankController.updateBank(current(), id, changes);
  });

  ipcMain.handle('deleteBank', async (event, { id, options }) => {
    return bankController.deleteBank(current(), id, options);
  });

  // Transações
  ipcMain.handle('addTransaction', async (event, tx) => {
    return transactionController.addTransaction(current(), tx);
  });

  ipcMain.handle('listTransactions', async () => {
    return transactionController.listTransactions(current());
  });

  ipcMain.handle('delete-transaction', async (event, { id }) => {
    return transactionController.deleteTransaction(current(), id);
  });

  ipcMain.handle('updateTransactionStatus', async (event, { id, status }) => {
    try {
      return await transactionController.updateTransactionStatus(current(), id, status);
    } catch (error) {
      console.error('Erro ao atualizar status:', error);
      return { success: false, message: 'Erro ao atualizar status.' };
    }
  });

  ipcMain.handle('updateTransaction', async (event, { id, updates }) => {
    try {
      return await transactionController.updateTransaction(current(), id, updates);
    } catch (error) {
      console.error('Erro ao atualizar transação:', error);
      return { success: false, message: 'Erro ao atualizar transação.' };
    }
  });

  // Backup e restauração (da conta conectada; ver src/server/controllers/backupController.js).
  // As janelas de arquivo são abertas aqui: as telas nunca informam caminhos de arquivo.
  ipcMain.handle('createBackup', async () => {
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
        message: `Backup salvo em ${filePath} (${transactions.length} transação(ões), ${banks.length} banco(s), ${categories.length} categoria(s) própria(s)).`
      };
    } catch (error) {
      console.error('Erro ao salvar o backup:', error);
      return { success: false, message: `Não foi possível salvar o backup: ${error.message}` };
    }
  });

  // 1º passo da restauração: escolher e conferir o arquivo, sem alterar nada.
  // O conteúdo fica guardado aqui; a tela recebe só um código para confirmar.
  ipcMain.handle('chooseBackupToRestore', async () => {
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
  ipcMain.handle('restoreBackup', async (event, token) => {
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

  // Importação
  ipcMain.handle('validateImportFile', async (event, transactions) => {
    try {
      return await importController.validateImportFile(transactions);
    } catch (error) {
      console.error('Erro ao validar arquivo:', error);
      return { success: false, message: 'Erro ao validar arquivo.' };
    }
  });

  ipcMain.handle('checkImportDuplicates', async (event, { transactions, bankId }) => {
    try {
      return await importController.checkImportDuplicates(current(), transactions, bankId);
    } catch (error) {
      console.error('Erro ao procurar transações repetidas:', error);
      return { success: false, message: 'Erro ao procurar transações repetidas.', duplicates: [] };
    }
  });

  ipcMain.handle('importTransactions', async (event, { transactions, bankId, options }) => {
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
